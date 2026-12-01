import 'dotenv/config';
import { z } from 'zod';
import db from '../../app/models';
import { summarizeSearchCalls, tokenCost, tokenPrices } from '../../app/services/searchMetrics';
import type { SearchSummaryRow } from '../../app/services/searchMetrics';

const daysSchema = z.coerce.number().int().min(1).max(90);

const argValue = (name: string): string | undefined => {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? undefined : process.argv[at + 1];
};

const percent = (part: number, whole: number): string => (whole === 0 ? '—' : `${Math.round((part / whole) * 100)}%`);
const ms = (value: number | null): string => (value === null ? '—' : `${(value / 1000).toFixed(1)}s`);
const round = (value: number | null): string => (value === null ? '—' : String(Math.round(value)));

const report = (row: SearchSummaryRow): string[] => {
  const asked = row.searches - row.cachedSearches;
  const prices = tokenPrices();
  const cost = prices ? tokenCost(row.inputTokens, row.outputTokens, prices) : null;
  return [
    `${row.model}, prompt v${row.promptVersion}`,
    `  searches            ${row.searches} (${percent(row.cachedSearches, row.searches)} answered from a saved list)`,
    `  asked Claude        ${asked}`,
    `  Claude time         median ${ms(row.medianMs)}, slowest 5% over ${ms(row.p95Ms)}`,
    `  tokens per answer   ${round(row.avgInputTokens)} in, ${round(row.avgOutputTokens)} out`,
    `  problems            ${row.partialReplies} cut off, ${row.emptyReplies} empty, ${row.invalidReplies} unusable, ${row.errors} failed (${percent(row.partialReplies + row.emptyReplies + row.invalidReplies + row.errors, asked)} of Claude answers)`,
    cost === null
      ? '  cost                set SEARCH_INPUT_USD_PER_MTOK and SEARCH_OUTPUT_USD_PER_MTOK to estimate'
      : `  cost                about $${cost.toFixed(2)} (${asked ? `$${(cost / asked).toFixed(4)} per answer from Claude` : 'no answers from Claude'})`,
  ];
};

const main = async (): Promise<void> => {
  const days = daysSchema.parse(argValue('days') ?? 30);
  const rows = await summarizeSearchCalls(days);
  console.log(`Searches in the last ${days} days\n`);
  console.log(rows.length ? rows.flatMap(row => [...report(row), '']).join('\n') : 'No searches recorded yet.');
  await db.sequelize.close();
};

main().catch(error => {
  console.error(error);
  process.exit(1);
});