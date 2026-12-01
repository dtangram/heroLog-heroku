import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import {
  askClaudeForComics, ComicListError, SEARCH_MODEL, SEARCH_PROMPT_VERSION, UnusableReplyError,
} from '../../app/routes/search';
import {
  compareSummaries, evalCasesSchema, evalSummarySchema, formatPercent, scoreCase, summarize,
} from '../../app/services/searchEval';
import type { CaseResult, EvalSummary, RunOutcome } from '../../app/services/searchEval';
import { tokenCost, tokenPrices } from '../../app/services/searchMetrics';
import { saveEvalRun } from '../../app/services/searchEvalStore';
import db from '../../app/models';
import { z } from 'zod';

// Built to dist/evals/search; cases and results stay in the source folder
const EVAL_DIR = path.resolve(__dirname, '..', '..', '..', 'evals', 'search');
const CASES_FILE = path.join(EVAL_DIR, 'cases.json');
const RESULTS_DIR = path.join(EVAL_DIR, 'results');

const argValue = (name: string): string | undefined => {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? undefined : process.argv[at + 1];
};

const runsSchema = z.coerce.number().int().min(1).max(10);

const askOnce = async (query: string): Promise<RunOutcome> => {
  try {
    const reply = await askClaudeForComics(query);
    return { comics: reply.comics, failure: null, inputTokens: reply.inputTokens, outputTokens: reply.outputTokens };
  } catch (error) {
    const tokens = error instanceof UnusableReplyError ? error.usage : { inputTokens: null, outputTokens: null };
    const unusable = error instanceof ComicListError;
    console.warn(`   "${query}": ${unusable ? 'unusable reply' : 'request failed'}: ${error instanceof Error ? error.message : error}`);
    return { comics: null, failure: unusable ? 'format' : 'error', ...tokens };
  }
};

const savedSchema = z.object({ summary: evalSummarySchema });

/** The most recent saved run, to compare with (results files sort by date) */
const lastSaved = (): { file: string; summary: EvalSummary } | null => {
  if (!fs.existsSync(RESULTS_DIR)) return null;
  const files = fs.readdirSync(RESULTS_DIR).filter(name => name.endsWith('.json')).sort();
  const file = files[files.length - 1];
  if (!file) return null;
  const saved = savedSchema.safeParse(JSON.parse(fs.readFileSync(path.join(RESULTS_DIR, file), 'utf8')));
  return saved.success ? { file, summary: saved.data.summary } : null;
};

const line = (result: CaseResult): string =>
  [
    result.id.padEnd(22),
    `recall ${formatPercent(result.recall).padStart(4)}`,
    `groups ${formatPercent(result.groupAccuracy).padStart(4)}`,
    `same-every-run ${formatPercent(result.groupAgreement).padStart(4)}`,
    result.formatFailures ? `unusable ${result.formatFailures}` : '',
    result.errors ? `failed ${result.errors}` : '',
    result.forbiddenFound ? `must-not-appear ${result.forbiddenFound}` : '',
    result.nonStorylineGrouped ? `grouped-non-storyline ${result.nonStorylineGrouped}` : '',
    result.duplicates ? `duplicates ${result.duplicates}` : '',
  ].filter(Boolean).join('  ');

const main = async (): Promise<void> => {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('ANTHROPIC_API_KEY is not set (add it to api/.env).');
    process.exit(1);
  }
  const runs = runsSchema.parse(argValue('runs') ?? 3);
  const only = argValue('case');
  const cases = evalCasesSchema.parse(JSON.parse(fs.readFileSync(CASES_FILE, 'utf8')))
    .filter(evalCase => !only || evalCase.id === only);
  if (cases.length === 0) {
    console.error(`No case called "${only}" in cases.json.`);
    process.exit(1);
  }

  console.log(`Search eval: ${cases.length} cases × ${runs} runs, ${SEARCH_MODEL}, prompt v${SEARCH_PROMPT_VERSION}\n`);
  const results: CaseResult[] = [];
  for (const evalCase of cases) {
    const outcomes: RunOutcome[] = [];
    for (let run = 0; run < runs; run++) outcomes.push(await askOnce(evalCase.query));
    const result = scoreCase(evalCase, outcomes);
    results.push(result);
    console.log(line(result));
    if (result.missing.length) console.log(`   missing: ${result.missing.join(', ')}`);
    result.wrongGroups.forEach(w => console.log(`   ${w.title}: expected ${w.expected}, got ${w.got}`));
  }

  const summary = summarize(SEARCH_MODEL, SEARCH_PROMPT_VERSION, runs, results);
  console.log(
    `\nOverall: recall ${formatPercent(summary.recall)}, grouping ${formatPercent(summary.groupAccuracy)}, ` +
    `same group every run ${formatPercent(summary.groupAgreement)}, list overlap ${formatPercent(summary.listOverlap)}`
  );
  const prices = tokenPrices();
  const cost = prices ? ` (about $${tokenCost(summary.inputTokens, summary.outputTokens, prices).toFixed(4)})` : '';
  console.log(`Tokens: ${summary.inputTokens} in, ${summary.outputTokens} out${cost}`);

  // A single case isn't a full run, so it isn't saved or compared
  if (only) return;
  const previous = lastSaved();
  if (previous) {
    const changes = compareSummaries(previous.summary, summary);
    console.log(`\nSince ${previous.file}:`);
    console.log(changes.length ? changes.map(change => `  ${change}`).join('\n') : '  no change');
  }
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const ranAt = new Date();
  const stamp = ranAt.toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const file = `${stamp}-v${SEARCH_PROMPT_VERSION}-${SEARCH_MODEL}.json`;
  fs.writeFileSync(path.join(RESULTS_DIR, file), JSON.stringify({ summary, results }, null, 2) + '\n');
  console.log(`\nSaved results/${file}`);

  // Also for the Search Quality page; the file is kept either way
  try {
    await saveEvalRun({ fileName: file, ranAt, summary, results });
    console.log('Saved to the database for the Search Quality page');
  } catch (error) {
    console.warn(`Not saved to the database (${error instanceof Error ? error.message : error}). Run npm run eval:search:import later.`);
  }
};

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.sequelize.close());