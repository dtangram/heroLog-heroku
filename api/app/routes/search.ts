import express, { Request, Response, NextFunction } from 'express';
import { requireIdentity, AuthRequest } from '../middleware/auth';
import { ownsParam } from '../middleware/ownership';
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { Pool } from 'pg';
import { z } from 'zod';
import type { ApiResult } from '../types/api';
import type { JsonValue } from '../types/json';
import { readSearchResults, saveSearchResults, searchCacheKey } from '../services/searchCache';
import { recordSearchCall } from '../services/searchMetrics';
import { createComicListParser } from '../services/comicListStream';

const router = express.Router();

router.use(requireIdentity);

/** A comic Claude suggests (All Comics and Find Missing) */
export interface SuggestedComic {
  title: string;
  description?: string;
  publisher?: string;
  year?: string | number;
  group?: string;
}

/** A row of the collection, with what Search needs to show and link to it */
interface OwnedComicRow {
  id: string;
  cbTitle: string;
  comicIssue: string | null;
  comicBookCover: string | null;
  titleId: string;
  publisherId: string;
  publisherName: string;
}

/** A comic to describe for My Collection search */
interface ComicToDescribeRow {
  id: string;
  title: string;
  author: string | null;
  penciler: string | null;
  year: number | null;
  comicIssue: string | null;
  volume: string | null;
  cbTitle: string;
}

/** A comic's prepared search data */
interface PreparedRow {
  comic_id: string;
  title: string;
  unfinished: boolean;
}

/** Search data still waiting for its embedding */
interface UnembeddedRow {
  id: number;
  title: string;
  description: string;
}

/** A My Collection match; Postgres may send the score as text */
interface MatchRow {
  comic_id: string;
  title: string;
  description: string;
  similarity: number | string;
}

interface Match {
  comic_id: string;
  title: string;
  description: string;
  similarity_score: number;
}

interface EnrichmentJobRow {
  id: number;
  user_id: string;
  total_comics: number;
  processed_comics: number;
  status: string;
  started_at: Date;
  completed_at: Date | null;
}

/** Every Search reply. Ownership checks reply with ApiResult's fields instead. */
interface SearchReply extends Partial<ApiResult> {
  status?: 'Success' | 'Failed' | 'Unavailable' | 'Empty' | 'Complete' | 'Running';
  query?: string;
  results?: object[];
  owned_counts?: Partial<Record<ResultGroup, number>>;
  job_id?: number;
  total_comics?: number;
  job?: Omit<EnrichmentJobRow, 'user_id'> & { percentage: number };
  stored_count?: number;
  comics?: Array<{ comic_id: string; title: string; description: string }>;
  embeddings_generated?: number;
}

/** ?q= as text; anything else (missing, repeated) is no search text */
const queryText = (value: Request['query'][string]): string => (typeof value === 'string' ? value : '');

/** An enrichment job (by :jobId) must belong to the requester */
const ownsJob = async (req: AuthRequest, res: Response<SearchReply>, next: NextFunction): Promise<void> => {
  try {
    const result = await getVectorDb().query<Pick<EnrichmentJobRow, 'user_id'>>(
      'SELECT user_id FROM enrichment_jobs WHERE id = $1;',
      [req.params.jobId]
    );
    if (String(result.rows[0]?.user_id ?? '').toLowerCase() !== String(req.user?.id ?? '').toLowerCase()) {
      res.status(404).json({ status: 'Failed', error: 'Job not found' });
      return;
    }
    next();
  } catch {
    res.status(404).json({ status: 'Failed', error: 'Job not found' });
  }
};

// ============================================================================
// DATABASE CONNECTIONS
// ============================================================================

let vectorDbPool: Pool | null = null;

const getVectorDb = (): Pool => {
  if (!vectorDbPool) {
    vectorDbPool = new Pool({
      host: process.env.STACKHERO_POSTGRESQL_HOST,
      port: Number(process.env.STACKHERO_POSTGRESQL_PORT),
      user: 'admin',
      password: process.env.STACKHERO_POSTGRESQL_ADMIN_PASSWORD,
      database: 'admin',
      ssl: { rejectUnauthorized: false }
    });
  }
  return vectorDbPool;
};

let herokuDbPool: Pool | null = null;

const getHerokuDb = (): Pool => {
  if (!herokuDbPool) {
    herokuDbPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false }
    });
  }
  return herokuDbPool;
};

// ============================================================================
// AI CLIENTS
// ============================================================================

const getAnthropic = () => new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY
});

const getOpenAI = () => new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

// ============================================================================
// HELPERS
// ============================================================================

const generateEmbedding = async (text: string): Promise<number[]> => {
  const openai = getOpenAI();
  const response = await openai.embeddings.create({
    model: 'text-embedding-3-small',
    input: text
  });
  return response.data[0].embedding;
};

// ============================================================================
// SEARCH SETTINGS
// ============================================================================

/** All Comics and Find Missing: Haiku is far cheaper than Opus and quick enough for a list of comics */
export const SEARCH_MODEL = 'claude-haiku-5-5';

/**
 * All Comics: most comics to show. A storyline (Knightfall, say) can run to
 * dozens of issues across several series.
 */
export const SEARCH_RESULT_COUNT = 40;

/** Room for 40 short results, plus any thinking the model does first */
const SEARCH_MAX_TOKENS = 8000;

/**
 * Raise when comicPrompt changes in a way that changes the answers, so lists
 * saved with the old prompt aren't reused (services/searchCache.ts).
 */
export const SEARCH_PROMPT_VERSION = 2;

/** My Collection: most matches to show */
export const COLLECTION_RESULT_LIMIT = 20;

/**
 * My Collection: weakest match to show (0–1, shown on the page as "% match").
 * Below this the comic has little to do with what was typed. Raise it for
 * fewer, closer matches; lower it to see more.
 */
export const COLLECTION_MIN_SIMILARITY = 0.25;

/**
 * My Collection: how far below the best match a comic can score and still be
 * shown. For "Knightfall saga" the Knightfall issues scored 36–47% and
 * unrelated Batman issues 25–32%, so a fixed floor alone let the unrelated
 * ones in. Keeping only what's close to the best match works whether a
 * search's scores run high or low. Lower it for fewer, closer matches.
 */
export const COLLECTION_MAX_GAP = 0.12;

/** The matches close enough to the best one (rows arrive best first) */
export const closeMatches = (rows: Match[]): Match[] => {
  if (rows.length === 0) return rows;
  const best = rows[0].similarity_score;
  return rows.filter(row => row.similarity_score >= best - COLLECTION_MAX_GAP);
};

/**
 * All the text in Claude's reply. Newer models can start a reply with a
 * thinking block, so the text isn't always the first block.
 */
export const replyText = (content: Array<{ type: string; text?: string }>): string =>
  content
    .filter(block => block.type === 'text' && typeof block.text === 'string')
    .map(block => block.text)
    .join('');

/**
 * The comics in Claude's reply. Takes the list from between the first [ and
 * the last ], so a sentence or a code fence around it doesn't matter.
 */
const suggestedComicSchema = z.looseObject({
  title: z.string(),
  // A field of the wrong kind is dropped rather than losing the comic
  description: z.string().optional().catch(undefined),
  publisher: z.string().optional().catch(undefined),
  year: z.union([z.string(), z.number()]).optional().catch(undefined),
  group: z.string().optional().catch(undefined),
});

/** Claude answered, but not with a list Search can use (counted apart from a failed request) */
export class ComicListError extends Error {}

export const parseComicList = (text: string): SuggestedComic[] => {
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start === -1 || end < start) {
    throw new ComicListError(`No comic list in Claude's reply: ${text.slice(0, 200)}`);
  }
  let parsed: JsonValue;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new ComicListError('Claude\'s reply was not valid JSON');
  }
  const list = z.array(z.json()).safeParse(parsed);
  if (!list.success) {
    throw new ComicListError('Claude\'s reply was not a list of comics');
  }
  return toSuggestedComics(list.data);
};

/** The comics in a list; items without a title can't be shown, so they're left out */
const toSuggestedComics = (items: JsonValue[]): SuggestedComic[] =>
  items.flatMap(item => {
    const comic = suggestedComicSchema.safeParse(item);
    return comic.success ? [comic.data] : [];
  });

/**
 * A comic's title in one form, so "Batman #0491" and "batman  #491" are the
 * same comic. Exact comparison only: "Batman #49" is not "Batman #491".
 */
export const normalizeTitle = (title: string): string =>
  String(title)
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/#\s*0*(\d)/g, '#$1')
    .replace(/\s+/g, ' ')
    .trim();

/** How results are grouped on the page; anything unexpected counts as Related */
export const RESULT_GROUPS = ['Main story', 'Tie-in', 'Related'] as const;
export type ResultGroup = typeof RESULT_GROUPS[number];

export const normalizeGroup = (group: string | null | undefined): ResultGroup => {
  const found = RESULT_GROUPS.find(g => g.toLowerCase() === String(group ?? '').trim().toLowerCase());
  return found ?? 'Related';
};

/**
 * Each comic once, in its first place, with a group Search knows. Claude
 * sometimes lists an issue twice, and "Batman #0491" is the same comic as
 * "batman #491".
 */
export const uniqueComics = (comics: SuggestedComic[]): SuggestedComic[] => {
  const seen = new Set<string>();
  return comics.flatMap(comic => {
    const key = normalizeTitle(comic.title);
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ ...comic, group: normalizeGroup(comic.group) }];
  });
};


/** A comic's title written the way the search data writes it */
const comicTitle = (row: { cbTitle: string; comicIssue: string | null }): string =>
  row.comicIssue == null || row.comicIssue === '' ? String(row.cbTitle) : `${row.cbTitle} #${row.comicIssue}`;

/**
 * The collector's comics, straight from the collection, with what Search needs
 * to show and link to each one.
 */
const getOwnedComics = async (userId: string): Promise<OwnedComicRow[]> => {
  const result = await getHerokuDb().query<OwnedComicRow>(`
    SELECT cb.id::text AS id, cbt."cbTitle", cb."comicIssue", cb."comicBookCover",
           cbt.id::text AS "titleId", cp.id::text AS "publisherId", cp."publisherName"
    FROM "ComicBooks" cb
    JOIN "ComicBookTitles" cbt ON cb."comicbooktitlerelId" = cbt.id
    JOIN "CollectionPublishers" cp ON cbt."collectpubId" = cp.id
    WHERE cp."collectpubUsersId" = $1
    ORDER BY cbt."cbTitle", cb."comicIssue";
  `, [userId]);
  return result.rows;
};

/** Claude's list for a search, with what the answer used */
export interface ClaudeComicsReply {
  comics: SuggestedComic[];
  inputTokens: number | null;
  outputTokens: number | null;
}

/** What a reply that couldn't be used still cost */
export interface ReplyUsage {
  inputTokens: number | null;
  outputTokens: number | null;
}

/** A reply Claude sent that held no usable list, with what it used */
export class UnusableReplyError extends ComicListError {
  constructor(message: string, readonly usage: ReplyUsage) {
    super(message);
  }
}

/**
 * Ask Claude for comics (always a fresh answer, never the saved list), and log
 * why if none come back. The eval (evals/search) calls this directly.
 */
export const askClaudeForComics = async (q: string): Promise<ClaudeComicsReply> => {
  const message = await getAnthropic().messages.create({
    model: SEARCH_MODEL,
    max_tokens: SEARCH_MAX_TOKENS,
    messages: [{ role: 'user', content: comicPrompt(q) }]
  });
  const usage: ReplyUsage = {
    inputTokens: message.usage?.input_tokens ?? null,
    outputTokens: message.usage?.output_tokens ?? null,
  };

  let comics: SuggestedComic[];
  try {
    comics = uniqueComics(parseComicList(replyText(message.content)));
  } catch (error) {
    if (error instanceof ComicListError) throw new UnusableReplyError(error.message, usage);
    throw error;
  }

  if (comics.length === 0) {
    console.warn(
      `⚠️ Claude returned no comics for "${q}" (stop: ${message.stop_reason}, blocks: ${message.content.map(b => b.type).join(', ')})`
    );
  }
  return { comics, ...usage };
};

/**
 * The comics for a search, the same every time: the first list Claude gives
 * is saved and reused, because asking again can give a different list or put
 * an issue in a different group. All Comics and Find Missing both use it.
 * Every search is recorded (services/searchMetrics.ts) without waiting for it.
 */
const findComics = async (q: string): Promise<SuggestedComic[]> => {
  const started = Date.now();
  const call = { query: q, model: SEARCH_MODEL, promptVersion: SEARCH_PROMPT_VERSION };
  const elapsed = () => Date.now() - started;

  const key = searchCacheKey(q, SEARCH_PROMPT_VERSION, SEARCH_MODEL);
  const saved = await readSearchResults(key);
  if (saved) {
    const comics = uniqueComics(toSuggestedComics(saved));
    if (comics.length > 0) {
      void recordSearchCall({ ...call, cached: true, durationMs: elapsed(), inputTokens: null, outputTokens: null, resultCount: comics.length, outcome: 'ok' });
      return comics;
    }
  }

  let reply: ClaudeComicsReply;
  try {
    reply = await askClaudeForComics(q);
  } catch (error) {
    const usage = error instanceof UnusableReplyError ? error.usage : { inputTokens: null, outputTokens: null };
    const outcome = error instanceof ComicListError ? 'invalid' : 'error';
    void recordSearchCall({ ...call, cached: false, durationMs: elapsed(), ...usage, resultCount: 0, outcome });
    throw error;
  }

  const { comics, inputTokens, outputTokens } = reply;
  void recordSearchCall({
    ...call, cached: false, durationMs: elapsed(), inputTokens, outputTokens,
    resultCount: comics.length, outcome: comics.length > 0 ? 'ok' : 'empty',
  });
  // An empty answer isn't kept, so the next search asks again
  if (comics.length > 0) await saveSearchResults(key, JSON.stringify(comics));
  return comics;
};

/**
 * Like findComics, but hands each comic to onComic as soon as Claude has
 * written it, so Search can show the first results within seconds. A saved
 * list is handed over at once. The whole list is saved and recorded as in
 * findComics. If Claude runs out of room partway, the comics that arrived are
 * kept and recorded as a partial answer.
 */
const streamComics = async (q: string, onComic: (comic: SuggestedComic) => void): Promise<SuggestedComic[]> => {
  const started = Date.now();
  const call = { query: q, model: SEARCH_MODEL, promptVersion: SEARCH_PROMPT_VERSION };
  const elapsed = () => Date.now() - started;

  const key = searchCacheKey(q, SEARCH_PROMPT_VERSION, SEARCH_MODEL);
  const saved = await readSearchResults(key);
  if (saved) {
    const comics = uniqueComics(toSuggestedComics(saved));
    if (comics.length > 0) {
      comics.forEach(onComic);
      void recordSearchCall({ ...call, cached: true, durationMs: elapsed(), inputTokens: null, outputTokens: null, resultCount: comics.length, outcome: 'ok' });
      return comics;
    }
  }

  const parser = createComicListParser();
  const seen = new Set<string>();
  const comics: SuggestedComic[] = [];
  let usage: ReplyUsage = { inputTokens: null, outputTokens: null };
  let stopReason: string | null = null;

  try {
    const stream = getAnthropic().messages.stream({
      model: SEARCH_MODEL,
      max_tokens: SEARCH_MAX_TOKENS,
      messages: [{ role: 'user', content: comicPrompt(q) }]
    });
    for await (const event of stream) {
      if (event.type !== 'content_block_delta' || event.delta.type !== 'text_delta') continue;
      for (const comic of uniqueComics(toSuggestedComics(parser.feed(event.delta.text)))) {
        const title = normalizeTitle(comic.title);
        if (seen.has(title)) continue;
        seen.add(title);
        comics.push(comic);
        onComic(comic);
      }
    }
    const message = await stream.finalMessage();
    usage = { inputTokens: message.usage?.input_tokens ?? null, outputTokens: message.usage?.output_tokens ?? null };
    stopReason = message.stop_reason;
  } catch (error) {
    void recordSearchCall({ ...call, cached: false, durationMs: elapsed(), ...usage, resultCount: comics.length, outcome: 'error' });
    throw error;
  }

  if (!parser.started) {
    void recordSearchCall({ ...call, cached: false, durationMs: elapsed(), ...usage, resultCount: 0, outcome: 'invalid' });
    throw new UnusableReplyError(`No comic list in Claude's reply (stop: ${stopReason})`, usage);
  }

  const complete = parser.finished;
  if (!complete) {
    console.warn(`⚠️ Claude's list for "${q}" was cut off after ${comics.length} comics (stop: ${stopReason})`);
  }
  void recordSearchCall({
    ...call, cached: false, durationMs: elapsed(), ...usage, resultCount: comics.length,
    outcome: comics.length === 0 ? 'empty' : complete ? 'ok' : 'partial',
  });
  if (comics.length > 0) await saveSearchResults(key, JSON.stringify(comics));
  return comics;
};

/** One line of a streamed search: a JSON object per line (application/x-ndjson) */
type StreamLine =
  | { type: 'start' }
  | { type: 'waiting' }
  | { type: 'comic'; comic: SuggestedComic & { already_owned: boolean; source: 'claude' } }
  | { type: 'done'; owned_counts?: Partial<Record<ResultGroup, number>> }
  | { type: 'error'; error: string };

/**
 * Heroku ends a request that sends nothing in its first 30 seconds, or in any
 * 55 seconds after that, so a line goes out at once and then every 10 seconds
 * while Claude is still thinking.
 */
export const STREAM_KEEPALIVE_MS = 10_000;

const openStream = (res: Response) => {
  res.status(200);
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  // The visitor may leave mid-search; the search still finishes and is saved
  const send = (line: StreamLine): void => {
    if (!res.writableEnded && !res.destroyed) res.write(`${JSON.stringify(line)}\n`);
  };
  send({ type: 'start' });
  const keepAlive = setInterval(() => send({ type: 'waiting' }), STREAM_KEEPALIVE_MS);

  const end = (line: StreamLine): void => {
    clearInterval(keepAlive);
    send(line);
    if (!res.writableEnded) res.end();
  };
  return { send, end };
};

const comicPrompt = (q: string): string => `
You are a comic book expert. A user is searching for: "${q}"

Return ONLY a JSON array with no other text, no markdown, no backticks, no explanation.
Just the raw JSON array starting with [ and ending with ]

If the search names a storyline, event or run, list every issue in it in its official reading order,
then its tie-ins, then related comics. Otherwise list the best matches first. Aim for ${SEARCH_RESULT_COUNT} comics;
return fewer only if fewer comics genuinely match.

Each item must have exactly these fields:
- title: series name and issue number, written like "Batman #497"
- description: one short sentence about tone and themes only
- publisher: publisher name
- year: publication year as a string
- group: exactly one of "Main story", "Tie-in" or "Related", decided by these rules:
  - "Main story": a numbered chapter in the storyline's official reading order, whatever series it ran in.
    A storyline that runs through several series has its main story in all of them: every chapter of
    Knightfall in Batman, Detective Comics, Shadow of the Bat and Legends of the Dark Knight is "Main story".
  - "Tie-in": an issue that crosses over with the storyline or is marked as part of it, but isn't one of
    its numbered chapters.
  - "Related": anything else, such as a prelude, an aftermath, or a comic that simply matches the search.
  If the search doesn't name a storyline, event or run, every comic is "Related".

Example of exact format to return:
[{"title": "Batman #497", "description": "A dark psychological thriller.", "publisher": "DC Comics", "year": "1993", "group": "Main story"}]`;

/**
 * Find Missing: keeps the comics the collector doesn't own (each once), and
 * counts the owned ones by group instead of showing them.
 */
export const splitMissing = (suggestions: SuggestedComic[], owned: Set<string>) => {
  const seen = new Set<string>();
  const ownedCounts: Partial<Record<ResultGroup, number>> = {};
  const results: Array<SuggestedComic & { already_owned: false; source: 'claude' }> = [];

  for (const result of suggestions) {
    const key = normalizeTitle(result.title);
    if (seen.has(key)) continue;
    seen.add(key);
    if (owned.has(key)) {
      const group = normalizeGroup(result.group);
      ownedCounts[group] = (ownedCounts[group] ?? 0) + 1;
    } else {
      results.push({ ...result, already_owned: false, source: 'claude' });
    }
  }
  return { results, ownedCounts };
};


// ============================================================================
// BACKGROUND ENRICHMENT PROCESSOR
// ============================================================================

/**
 * OpenAI refuses with 429 when the account is out of credits
 * ("insufficient_quota") or busy. Retrying the rest of a batch then only
 * fails again, so a job stops and the next visit to Search starts over.
 */
export const isOpenAIUnavailable = (error: Error): boolean => {
  // OpenAI's errors (OpenAI.APIError) carry these fields
  const status = 'status' in error ? error.status : undefined;
  const code = 'code' in error ? error.code : undefined;
  const detail = 'error' in error && typeof error.error === 'object' && error.error !== null ? error.error : undefined;
  const type = detail && 'type' in detail ? detail.type : undefined;
  return status === 429 || code === 'insufficient_quota' || type === 'insufficient_quota';
};

/**
 * Which of the owner's comics have no search data yet. Also removes search
 * data for comics that no longer exist, so deleted comics stop turning up in
 * My Collection results.
 */
export const findComicsMissingSearchData = async (
  userId: string
): Promise<{ total: number; missingIds: string[] }> => {
  const owned = await getHerokuDb().query<Pick<OwnedComicRow, 'id' | 'cbTitle' | 'comicIssue'>>(`
    SELECT cb.id::text AS id, cbt."cbTitle", cb."comicIssue"
    FROM "ComicBooks" cb
    JOIN "ComicBookTitles" cbt ON cb."comicbooktitlerelId" = cbt.id
    JOIN "CollectionPublishers" cp ON cbt."collectpubId" = cp.id
    WHERE cp."collectpubUsersId" = $1;
  `, [userId]);
  const ownedIds = owned.rows.map(row => row.id);
  // Written exactly as the search data writes it
  const currentTitle = new Map<string, string>(
    owned.rows.map(row => [row.id, normalizeTitle(`${row.cbTitle} #${row.comicIssue}`)])
  );

  const prepared = await getVectorDb().query<PreparedRow>(
    'SELECT comic_id, title, embedding IS NULL AS unfinished FROM comic_embeddings WHERE user_id = $1;',
    [userId]
  );

  // Search data is out of date when the comic was edited after it was prepared
  // (a corrected issue number, say), or unfinished when it has no embedding.
  // Either way the comic can't be found, so it's prepared again.
  const preparedIds = new Set<string>();
  const staleIds: string[] = [];
  for (const row of prepared.rows) {
    const id = String(row.comic_id);
    const title = currentTitle.get(id);
    if (title === undefined || row.unfinished || normalizeTitle(row.title) !== title) {
      staleIds.push(id);
    } else {
      preparedIds.add(id);
    }
  }
  if (staleIds.length > 0) {
    await getVectorDb().query(
      'DELETE FROM comic_embeddings WHERE user_id = $1 AND comic_id = ANY($2::text[]);',
      [userId, staleIds]
    );
  }

  return { total: ownedIds.length, missingIds: ownedIds.filter(id => !preparedIds.has(id)) };
};

const BATCH_SIZE = 10;

/**
 * Prepares the given comics for My Collection search: Claude writes a
 * description, OpenAI turns it into an embedding. Works through the list by
 * ID (the old offset-based loop skipped every other batch), and stops early if
 * OpenAI is unavailable instead of failing every remaining comic.
 */
const processEnrichmentJob = async (userId: string, jobId: number, comicIds: string[]): Promise<void> => {
  const setStatus = (status: 'completed' | 'failed') =>
    getVectorDb().query(
      `UPDATE enrichment_jobs SET status = $2, completed_at = CURRENT_TIMESTAMP WHERE id = $1;`,
      [jobId, status]
    );

  try {
    for (let start = 0; start < comicIds.length; start += BATCH_SIZE) {
      const jobCheck = await getVectorDb().query<Pick<EnrichmentJobRow, 'status'>>(
        'SELECT status FROM enrichment_jobs WHERE id = $1;',
        [jobId]
      );
      if (jobCheck.rows[0]?.status === 'cancelled') {
        console.log(`🛑 Job ${jobId} cancelled`);
        return;
      }

      const comicsResult = await getHerokuDb().query<ComicToDescribeRow>(`
        SELECT 
          cb.id,
          cb.title,
          cb.author,
          cb.penciler,
          cb.year,
          cb."comicIssue",
          cb.volume,
          cbt."cbTitle"
        FROM "ComicBooks" cb
        JOIN "ComicBookTitles" cbt ON cb."comicbooktitlerelId" = cbt.id
        JOIN "CollectionPublishers" cp ON cbt."collectpubId" = cp.id
        WHERE cp."collectpubUsersId" = $1 AND cb.id::text = ANY($2::text[]);
      `, [userId, comicIds.slice(start, start + BATCH_SIZE)]);

      for (const comic of comicsResult.rows) {
        const { id, title, author, penciler, year, comicIssue, volume, cbTitle } = comic;

        try {
          // Generate description with Claude
          const message = await getAnthropic().messages.create({
            model: 'claude-opus-4-5',
            max_tokens: 200,
            messages: [{
              role: 'user',
              content: `Generate a rich, detailed description for this comic book that captures its themes, tone, era, and significance.

Comic Details:
- Series: ${cbTitle}
- Title: ${title}
- Issue: #${comicIssue}
- Volume: ${volume}
- Year: ${year ?? 'Unknown'}
- Author: ${author ?? 'Unknown'}
- Penciler: ${penciler ?? 'Unknown'}

Write 2-3 sentences describing the tone, themes, era, and what makes this comic notable.
Focus on information that would help someone find this comic through a search like 
"dark 90s Batman" or "classic detective stories".
Return only the description, no additional text.`
            }]
          });

          // An empty description can't be embedded, so fall back to the comic's details
          const description = replyText(message.content).trim() ||
            [`${cbTitle} #${comicIssue}`, title, year, author, penciler].filter(Boolean).join(', ');

          // Generate embedding
          const embedding = await generateEmbedding(description);
          const embeddingStr = `[${embedding.join(',')}]`;

          // Store in Stackhero
          await getVectorDb().query(`
            INSERT INTO comic_embeddings 
              (comic_id, user_id, title, description, embedding)
            VALUES ($1, $2, $3, $4, $5::vector)
            ON CONFLICT DO NOTHING;
          `, [
            String(id),
            userId,
            `${cbTitle} #${comicIssue}`,
            description,
            embeddingStr
          ]);

          await getVectorDb().query(
            'UPDATE enrichment_jobs SET processed_comics = processed_comics + 1 WHERE id = $1;',
            [jobId]
          );

          console.log(`✅ Enriched: ${cbTitle} #${comicIssue}`);
        } catch (comicError) {
          if (comicError instanceof Error && isOpenAIUnavailable(comicError)) {
            console.error(`🛑 Job ${jobId} stopped: OpenAI is unavailable (out of credits or rate limited)`);
            await setStatus('failed');
            return;
          }
          console.error(`❌ Failed to enrich comic ${id}:`, comicError);
        }
      }
    }

    await setStatus('completed');
    console.log(`✅ Job ${jobId} completed`);
  } catch (error) {
    await setStatus('failed');
    console.error(`❌ Job ${jobId} failed:`, error);
  }
};

// ============================================================================
// ROUTES
// ============================================================================

// Enrich and store comics with Claude descriptions (legacy — limit 10)
router.get('/enrich-and-store/:userId', ownsParam('userId'), async (req: AuthRequest, res: Response<SearchReply>) => {
  const { userId } = req.params;

  try {
    const comicsResult = await getHerokuDb().query<ComicToDescribeRow>(`
      SELECT 
        cb.id,
        cb.title,
        cb.author,
        cb.penciler,
        cb.year,
        cb."comicIssue",
        cb.volume,
        cbt."cbTitle"
      FROM "ComicBooks" cb
      JOIN "ComicBookTitles" cbt ON cb."comicbooktitlerelId" = cbt.id
      JOIN "CollectionPublishers" cp ON cbt."collectpubId" = cp.id
      WHERE cp."collectpubUsersId" = $1
      LIMIT 10;
    `, [userId]);

    const stored: Array<{ comic_id: string; title: string; description: string }> = [];

    for (const comic of comicsResult.rows) {
      const { id, title, author, penciler, year, comicIssue, volume, cbTitle } = comic;

      const message = await getAnthropic().messages.create({
        model: 'claude-opus-4-5',
        max_tokens: 200,
        messages: [{
          role: 'user',
          content: `Generate a rich, detailed description for this comic book that captures its themes, tone, era, and significance.

Comic Details:
- Series: ${cbTitle}
- Title: ${title}
- Issue: #${comicIssue}
- Volume: ${volume}
- Year: ${year ?? 'Unknown'}
- Author: ${author ?? 'Unknown'}
- Penciler: ${penciler ?? 'Unknown'}

Write 2-3 sentences describing the tone, themes, era, and what makes this comic notable.
Focus on information that would help someone find this comic through a search like 
"dark 90s Batman" or "classic detective stories".
Return only the description, no additional text.`
        }]
      });

      const description = message.content[0].type === 'text'
        ? message.content[0].text
        : '';

      await getVectorDb().query(`
        INSERT INTO comic_embeddings (comic_id, user_id, title, description)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT DO NOTHING;
      `, [String(id), userId, `${cbTitle} #${comicIssue}`, description]);

      stored.push({ comic_id: String(id), title: `${cbTitle} #${comicIssue}`, description });
    }

    res.json({ status: 'Success', stored_count: stored.length, comics: stored });

  } catch (error) {
    console.error('❌ Enrich and store error:', error);
    res.status(500).json({ status: 'Failed', error: String(error) });
  }
});

// Generate embeddings for stored comics
router.get('/generate-embeddings/:userId', ownsParam('userId'), async (req: AuthRequest, res: Response<SearchReply>) => {
  const { userId } = req.params;

  try {
    const result = await getVectorDb().query<UnembeddedRow>(`
      SELECT id, title, description
      FROM comic_embeddings
      WHERE user_id = $1
      AND embedding IS NULL;
    `, [userId]);

    let updatedCount = 0;

    for (const comic of result.rows) {
      const embedding = await generateEmbedding(comic.description);
      const embeddingStr = `[${embedding.join(',')}]`;

      await getVectorDb().query(`
        UPDATE comic_embeddings
        SET embedding = $1::vector
        WHERE id = $2;
      `, [embeddingStr, comic.id]);

      updatedCount++;
    }

    res.json({ status: 'Success', embeddings_generated: updatedCount });

  } catch (error) {
    console.error('❌ Generate embeddings error:', error);
    res.status(500).json({ status: 'Failed', error: String(error) });
  }
});

// Semantic search within user's collection
router.get('/search/:userId', ownsParam('userId'), async (req: AuthRequest, res: Response<SearchReply>) => {
  const { userId } = req.params;
  const q = queryText(req.query.q);

  try {
    const queryEmbedding = await generateEmbedding(q);
    const embeddingStr = `[${queryEmbedding.join(',')}]`;

    const result = await getVectorDb().query<MatchRow>(`
      SELECT 
        comic_id,
        title,
        description,
        1 - (embedding <=> $1::vector) as similarity
      FROM comic_embeddings
      WHERE user_id = $2
        AND embedding IS NOT NULL
        AND 1 - (embedding <=> $1::vector) >= $3
      ORDER BY embedding <=> $1::vector
      LIMIT $4;
    `, [embeddingStr, userId, COLLECTION_MIN_SIMILARITY, COLLECTION_RESULT_LIMIT]);

    const matches = closeMatches(result.rows.map(row => ({
      comic_id: row.comic_id,
      title: row.title,
      description: row.description,
      similarity_score: parseFloat(parseFloat(String(row.similarity)).toFixed(4))
    })));

    // The cover and where each comic lives, so a result can show and link to it
    const details = new Map((matches.length ? await getOwnedComics(userId) : []).map(comic => [comic.id, comic]));
    const results = matches.map(match => {
      const comic = details.get(String(match.comic_id));
      return {
        ...match,
        cover: comic?.comicBookCover || null,
        publisher_id: comic?.publisherId ?? null,
        publisher_name: comic?.publisherName ?? null,
        title_id: comic?.titleId ?? null,
        series: comic?.cbTitle ?? null,
      };
    });

    res.json({ status: 'Success', query: q, results });

  } catch (error) {
    console.error('❌ Search error:', error);
    if (error instanceof Error && isOpenAIUnavailable(error)) {
      // Out of OpenAI credits or rate limited: not the visitor's fault, and temporary
      res.status(503).json({ status: 'Unavailable', error: 'Collection search is temporarily unavailable' });
      return;
    }
    res.status(500).json({ status: 'Failed', error: String(error) });
  }
});

// Search all comics using Claude knowledge
router.get('/search-all', async (req: AuthRequest, res: Response<SearchReply>) => {
  const q = queryText(req.query.q);
  const userId = req.user?.id;

  try {
    // Asked at the same time as Claude, so marking owned comics adds no wait
    const [comics, ownedComics] = await Promise.all([
      findComics(q),
      userId ? getOwnedComics(userId) : Promise.resolve([]),
    ]);
    const owned = new Set(ownedComics.map(comic => normalizeTitle(comicTitle(comic))));

    const results = comics.map(result => ({
      ...result,
      already_owned: owned.has(normalizeTitle(result.title)),
      source: 'claude'
    }));

    res.json({ status: 'Success', query: q, results });

  } catch (error) {
    console.error('❌ Search all error:', error);
    res.status(500).json({ status: 'Failed', error: String(error) });
  }
});

// Find comics user doesn't own
/**
 * All Comics, streamed: each comic as soon as Claude has written it, then
 * "done". Same comics, groups and owned marks as /search-all.
 */
router.get('/search-all/stream', async (req: AuthRequest, res: Response) => {
  const q = queryText(req.query.q);
  const userId = req.user?.id;
  const stream = openStream(res);

  try {
    const ownedComics = userId ? await getOwnedComics(userId) : [];
    const owned = new Set(ownedComics.map(comic => normalizeTitle(comicTitle(comic))));
    await streamComics(q, comic => stream.send({
      type: 'comic',
      comic: { ...comic, already_owned: owned.has(normalizeTitle(comic.title)), source: 'claude' },
    }));
    stream.end({ type: 'done' });
  } catch (error) {
    console.error('❌ Search all (streamed) error:', error);
    stream.end({ type: 'error', error: 'The search could not be finished.' });
  }
});

/**
 * Find Missing, streamed: only the comics the collector doesn't own, as they
 * arrive, then "done" with how many of each group they already own.
 */
router.get('/search-missing/:userId/stream', ownsParam('userId'), async (req: AuthRequest, res: Response) => {
  const { userId } = req.params;
  const q = queryText(req.query.q);
  const stream = openStream(res);

  try {
    const ownedComics = await getOwnedComics(userId);
    const owned = new Set(ownedComics.map(comic => normalizeTitle(comicTitle(comic))));
    const ownedCounts: Partial<Record<ResultGroup, number>> = {};
    await streamComics(q, comic => {
      if (owned.has(normalizeTitle(comic.title))) {
        const group = normalizeGroup(comic.group);
        ownedCounts[group] = (ownedCounts[group] ?? 0) + 1;
        return;
      }
      stream.send({ type: 'comic', comic: { ...comic, already_owned: false, source: 'claude' } });
    });
    stream.end({ type: 'done', owned_counts: ownedCounts });
  } catch (error) {
    console.error('❌ Search missing (streamed) error:', error);
    stream.end({ type: 'error', error: 'The search could not be finished.' });
  }
});

router.get('/search-missing/:userId', ownsParam('userId'), async (req: AuthRequest, res: Response<SearchReply>) => {
  const { userId } = req.params;
  const q = queryText(req.query.q);

  try {
    // From the collection itself, so a comic counts as owned even before it's
    // ready for My Collection search
    // The same list as All Comics, so both show the same comics in the same groups
    const [suggestions, ownedComics] = await Promise.all([findComics(q), getOwnedComics(userId)]);
    const owned = new Set(ownedComics.map(comic => normalizeTitle(comicTitle(comic))));

    const { results, ownedCounts } = splitMissing(suggestions, owned);

    // owned_counts: how many of each group they already own, so the page can say
    // "You own all 10 main story issues" instead of leaving that group out silently
    res.json({ status: 'Success', query: q, results, owned_counts: ownedCounts });

  } catch (error) {
    console.error('❌ Search missing error:', error);
    res.status(500).json({ status: 'Failed', error: String(error) });
  }
});

// Start enrichment job
/** A job started this recently and still "running" is assumed to be alive */
const RUNNING_JOB_WINDOW_MINUTES = 30;

// Prepare any of the owner's comics that are missing search data.
// The Search page calls this on every visit, so it's cheap when nothing is
// missing and never starts a second job while one is running.
router.post('/enrich-all/:userId', ownsParam('userId'), async (req: AuthRequest, res: Response<SearchReply>): Promise<void> => {
  const { userId } = req.params;

  try {
    const { total, missingIds } = await findComicsMissingSearchData(userId);

    if (total === 0) {
      res.json({ status: 'Empty', message: 'No comics found in your collection. Add some comics first!' });
      return;
    }

    if (missingIds.length === 0) {
      res.json({ status: 'Complete', message: 'Collection already fully enriched' });
      return;
    }

    const running = await getVectorDb().query<Pick<EnrichmentJobRow, 'id' | 'total_comics'>>(`
      SELECT id, total_comics FROM enrichment_jobs
      WHERE user_id = $1 AND status = 'running'
        AND started_at > NOW() - ($2 || ' minutes')::interval
      ORDER BY started_at DESC
      LIMIT 1;
    `, [userId, String(RUNNING_JOB_WINDOW_MINUTES)]);

    if (running.rows.length > 0) {
      res.json({
        status: 'Running',
        message: 'Enrichment job already running',
        job_id: running.rows[0].id,
        total_comics: running.rows[0].total_comics
      });
      return;
    }

    const jobResult = await getVectorDb().query<Pick<EnrichmentJobRow, 'id'>>(`
      INSERT INTO enrichment_jobs (user_id, total_comics, status)
      VALUES ($1, $2, 'running')
      RETURNING id;
    `, [userId, missingIds.length]);

    const jobId = jobResult.rows[0].id;

    processEnrichmentJob(userId, jobId, missingIds).catch(err => {
      console.error('❌ Enrichment job failed:', err);
    });

    res.json({
      status: 'Success',
      message: 'Enrichment job started',
      job_id: jobId,
      total_comics: missingIds.length
    });

  } catch (error) {
    console.error('❌ Start enrichment error:', error);
    res.status(500).json({ status: 'Failed', error: String(error) });
  }
});

// Check enrichment job progress
router.get('/enrich-progress/:jobId', ownsJob, async (req: AuthRequest, res: Response<SearchReply>): Promise<void> => {
  const { jobId } = req.params;

  try {
    const result = await getVectorDb().query<EnrichmentJobRow>(`
      SELECT 
        id,
        user_id,
        total_comics,
        processed_comics,
        status,
        started_at,
        completed_at
      FROM enrichment_jobs
      WHERE id = $1;
    `, [jobId]);

    if (result.rows.length === 0) {
      res.status(404).json({ status: 'Failed', error: 'Job not found' });
      return;
    }

    const job = result.rows[0];
    const percentage = job.total_comics > 0
      ? Math.round((job.processed_comics / job.total_comics) * 100)
      : 0;

    res.json({
      status: 'Success',
      job: {
        id: job.id,
        total_comics: job.total_comics,
        processed_comics: job.processed_comics,
        percentage,
        status: job.status,
        started_at: job.started_at,
        completed_at: job.completed_at
      }
    });

  } catch (error) {
    console.error('❌ Progress check error:', error);
    res.status(500).json({ status: 'Failed', error: String(error) });
  }
});

// Cancel enrichment job
router.post('/enrich-cancel/:jobId', ownsJob, async (req: AuthRequest, res: Response<SearchReply>) => {
  const { jobId } = req.params;

  try {
    await getVectorDb().query(`
      UPDATE enrichment_jobs
      SET status = 'cancelled', completed_at = CURRENT_TIMESTAMP
      WHERE id = $1;
    `, [jobId]);

    res.json({ status: 'Success', message: 'Job cancelled' });

  } catch (error) {
    console.error('❌ Cancel job error:', error);
    res.status(500).json({ status: 'Failed', error: String(error) });
  }
});

/**
 * Moves search data from one owner to another, when a guest's collection
 * becomes their account's (services/guestSession.ts).
 */
export const moveSearchData = async (fromId: string, toId: string): Promise<void> => {
  await getVectorDb().query('UPDATE comic_embeddings SET user_id = $1 WHERE user_id = $2;', [toId, fromId]);
};

/**
 * Forgets one comic's search data after it's edited, so the next visit to
 * Search prepares it again with the new details.
 */
export const clearComicSearchData = async (comicId: string): Promise<void> => {
  await getVectorDb().query('DELETE FROM comic_embeddings WHERE comic_id = $1;', [String(comicId)]);
};

/** Removes an owner's search data when their account is deleted. */
export const deleteSearchData = async (ownerId: string): Promise<void> => {
  await getVectorDb().query('DELETE FROM comic_embeddings WHERE user_id = $1;', [ownerId]);
};

export default router;