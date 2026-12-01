import { QueryTypes } from 'sequelize';
import { z } from 'zod';
import db from '../models';
import { normalizeQuery } from './searchCache';

/** Rows older than this are cleared out */
export const SEARCH_CALL_DAYS = 90;

/** The longest search text kept */
const QUERY_MAX_LENGTH = 200;

/** partial: Claude ran out of room partway, so only the comics before that were kept */
export type SearchOutcome = 'ok' | 'partial' | 'empty' | 'invalid' | 'error';

export interface SearchCall {
  query: string;
  model: string;
  promptVersion: number;
  /** Answered from a saved list, without asking Claude */
  cached: boolean;
  durationMs: number;
  /** Only for answers from Claude */
  inputTokens: number | null;
  outputTokens: number | null;
  resultCount: number;
  outcome: SearchOutcome;
}

/** Writes the log line and the row. Never throws, so callers needn't wait for it. */
export const recordSearchCall = async (call: SearchCall): Promise<void> => {
  const row = { ...call, query: normalizeQuery(call.query).slice(0, QUERY_MAX_LENGTH) };
  console.log(JSON.stringify({ event: 'search_call', ...row }));
  try {
    await db.sequelize.query(
      `INSERT INTO "SearchCalls"
         (query, model, "promptVersion", cached, "durationMs", "inputTokens", "outputTokens", "resultCount", outcome, "createdAt")
       VALUES (:query, :model, :promptVersion, :cached, :durationMs, :inputTokens, :outputTokens, :resultCount, :outcome, NOW())`,
      { replacements: row, type: QueryTypes.INSERT }
    );
    await db.sequelize.query(
      `DELETE FROM "SearchCalls" WHERE "createdAt" < NOW() - make_interval(days => :days)`,
      { replacements: { days: SEARCH_CALL_DAYS }, type: QueryTypes.BULKDELETE }
    );
  } catch (error) {
    console.warn('⚠️ Search call could not be recorded:', error instanceof Error ? error.message : error);
  }
};

/** Postgres sends counts and averages as text; null when there were no rows */
const num = z.coerce.number();
const maybeNum = z.union([z.null(), z.coerce.number()]);

const summaryRowSchema = z.object({
  model: z.string(),
  promptVersion: num,
  searches: num,
  cachedSearches: num,
  medianMs: maybeNum,
  p95Ms: maybeNum,
  avgInputTokens: maybeNum,
  avgOutputTokens: maybeNum,
  inputTokens: num,
  outputTokens: num,
  partialReplies: num,
  emptyReplies: num,
  invalidReplies: num,
  errors: num,
});

export type SearchSummaryRow = z.infer<typeof summaryRowSchema>;

/**
 * The searches of the last `days` days, by model and prompt version. Times
 * and tokens are for answers from Claude only; saved lists answer in a few ms.
 */
export const summarizeSearchCalls = async (days: number): Promise<SearchSummaryRow[]> => {
  const rows = await db.sequelize.query(
    `SELECT model,
            "promptVersion",
            COUNT(*) AS searches,
            COUNT(*) FILTER (WHERE cached) AS "cachedSearches",
            percentile_cont(0.5) WITHIN GROUP (ORDER BY "durationMs") FILTER (WHERE NOT cached) AS "medianMs",
            percentile_cont(0.95) WITHIN GROUP (ORDER BY "durationMs") FILTER (WHERE NOT cached) AS "p95Ms",
            AVG("inputTokens") FILTER (WHERE NOT cached) AS "avgInputTokens",
            AVG("outputTokens") FILTER (WHERE NOT cached) AS "avgOutputTokens",
            COALESCE(SUM("inputTokens"), 0) AS "inputTokens",
            COALESCE(SUM("outputTokens"), 0) AS "outputTokens",
            COUNT(*) FILTER (WHERE outcome = 'partial') AS "partialReplies",
            COUNT(*) FILTER (WHERE outcome = 'empty') AS "emptyReplies",
            COUNT(*) FILTER (WHERE outcome = 'invalid') AS "invalidReplies",
            COUNT(*) FILTER (WHERE outcome = 'error') AS errors
       FROM "SearchCalls"
      WHERE "createdAt" > NOW() - make_interval(days => :days)
      GROUP BY model, "promptVersion"
      ORDER BY model, "promptVersion"`,
    { replacements: { days }, type: QueryTypes.SELECT }
  );
  return z.array(summaryRowSchema).parse(rows);
};

/** US dollars per million tokens, from SEARCH_INPUT_USD_PER_MTOK and SEARCH_OUTPUT_USD_PER_MTOK */
export interface TokenPrices {
  inputPerMillion: number;
  outputPerMillion: number;
}

const priceSchema = z.coerce.number().positive();

/**
 * The model's prices, when both are set. They're settings rather than code
 * because prices change; without them the report shows tokens only.
 */
export const tokenPrices = (env: NodeJS.ProcessEnv = process.env): TokenPrices | null => {
  const input = priceSchema.safeParse(env.SEARCH_INPUT_USD_PER_MTOK);
  const output = priceSchema.safeParse(env.SEARCH_OUTPUT_USD_PER_MTOK);
  return input.success && output.success ? { inputPerMillion: input.data, outputPerMillion: output.data } : null;
};

export const tokenCost = (inputTokens: number, outputTokens: number, prices: TokenPrices): number =>
  (inputTokens * prices.inputPerMillion + outputTokens * prices.outputPerMillion) / 1_000_000;