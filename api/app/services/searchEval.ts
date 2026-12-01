import { z } from 'zod';
import { normalizeGroup, normalizeTitle, RESULT_GROUPS } from '../routes/search';
import type { ResultGroup, SuggestedComic } from '../routes/search';

const expectedComicSchema = z.object({
  title: z.string().min(1),
  // Left out when only finding the issue matters, not its group
  group: z.enum(RESULT_GROUPS).optional(),
});

const evalCaseSchema = z.object({
  id: z.string().min(1),
  query: z.string().min(1),
  /** The search names a storyline, event or run (otherwise every comic should be Related) */
  storyline: z.boolean(),
  mustInclude: z.array(expectedComicSchema),
  /** Issues that must not appear: made up, or from another storyline */
  mustExclude: z.array(z.string().min(1)),
  notes: z.string().optional(),
});

export const evalCasesSchema = z.array(evalCaseSchema).min(1);
export type EvalCase = z.infer<typeof evalCaseSchema>;

const wrongGroupSchema = z.object({
  title: z.string(),
  expected: z.enum(RESULT_GROUPS),
  got: z.enum(RESULT_GROUPS),
});
export type WrongGroup = z.infer<typeof wrongGroupSchema>;

/** One answer to one test search */
export interface RunScore {
  resultCount: number;
  /** Share of mustInclude found; null when the case lists none */
  recall: number | null;
  /** Of the mustInclude issues found that name a group, the share in that group */
  groupAccuracy: number | null;
  missing: string[];
  wrongGroups: WrongGroup[];
  forbiddenFound: string[];
  /** Not a storyline, yet labelled Main story or Tie-in */
  nonStorylineGrouped: string[];
  duplicates: string[];
}

const share = (part: number, whole: number): number | null => (whole === 0 ? null : part / whole);

export const scoreRun = (evalCase: EvalCase, comics: SuggestedComic[]): RunScore => {
  const byTitle = new Map<string, ResultGroup>();
  const duplicates: string[] = [];
  for (const comic of comics) {
    const title = normalizeTitle(comic.title);
    if (byTitle.has(title)) duplicates.push(comic.title);
    else byTitle.set(title, normalizeGroup(comic.group));
  }

  const found = evalCase.mustInclude.filter(expected => byTitle.has(normalizeTitle(expected.title)));
  const missing = evalCase.mustInclude.filter(expected => !byTitle.has(normalizeTitle(expected.title))).map(e => e.title);

  const grouped = found.filter(expected => expected.group);
  const wrongGroups = grouped.flatMap(expected => {
    const got = byTitle.get(normalizeTitle(expected.title));
    return expected.group && got && got !== expected.group ? [{ title: expected.title, expected: expected.group, got }] : [];
  });

  return {
    resultCount: comics.length,
    recall: share(found.length, evalCase.mustInclude.length),
    groupAccuracy: share(grouped.length - wrongGroups.length, grouped.length),
    missing,
    wrongGroups,
    forbiddenFound: evalCase.mustExclude.filter(title => byTitle.has(normalizeTitle(title))),
    nonStorylineGrouped: evalCase.storyline
      ? []
      : comics.filter(comic => normalizeGroup(comic.group) !== 'Related').map(comic => comic.title),
    duplicates,
  };
};

export interface Stability {
  /** How alike the lists are between runs (average Jaccard overlap of titles) */
  listOverlap: number | null;
  /** Of the comics every run returned, the share given the same group every time */
  groupAgreement: number | null;
}

export const stability = (runs: SuggestedComic[][]): Stability => {
  if (runs.length < 2) return { listOverlap: null, groupAgreement: null };
  const maps = runs.map(run => new Map(run.map(comic => [normalizeTitle(comic.title), normalizeGroup(comic.group)])));

  const overlaps: number[] = [];
  for (let a = 0; a < maps.length; a++) {
    for (let b = a + 1; b < maps.length; b++) {
      const union = new Set([...maps[a].keys(), ...maps[b].keys()]);
      const both = [...maps[a].keys()].filter(title => maps[b].has(title)).length;
      overlaps.push(union.size === 0 ? 1 : both / union.size);
    }
  }

  const inEvery = [...maps[0].keys()].filter(title => maps.every(map => map.has(title)));
  const sameGroup = inEvery.filter(title => maps.every(map => map.get(title) === maps[0].get(title))).length;

  return {
    listOverlap: overlaps.reduce((sum, value) => sum + value, 0) / overlaps.length,
    groupAgreement: share(sameGroup, inEvery.length),
  };
};

const average = (values: Array<number | null>): number | null => {
  const known = values.filter((value): value is number => value !== null);
  return known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0) / known.length;
};

const nullableShare = z.number().min(0).max(1).nullable();
const tally = z.number().int().min(0);

/** A test search across all its runs (saved in results files and in "SearchEvalRuns") */
export const caseResultSchema = z.object({
  id: z.string(),
  query: z.string(),
  runs: tally,
  /** Replies with no usable list */
  formatFailures: tally,
  /** Requests that failed outright */
  errors: tally,
  recall: nullableShare,
  groupAccuracy: nullableShare,
  forbiddenFound: tally,
  nonStorylineGrouped: tally,
  duplicates: tally,
  listOverlap: nullableShare,
  groupAgreement: nullableShare,
  inputTokens: tally,
  outputTokens: tally,
  /** Issues some run missed, and groups some run got wrong, to show what to look at */
  missing: z.array(z.string()),
  wrongGroups: z.array(wrongGroupSchema),
});
export type CaseResult = z.infer<typeof caseResultSchema>;

export interface RunOutcome {
  comics: SuggestedComic[] | null;
  failure: 'format' | 'error' | null;
  inputTokens: number | null;
  outputTokens: number | null;
}

export const scoreCase = (evalCase: EvalCase, outcomes: RunOutcome[]): CaseResult => {
  const answered = outcomes.flatMap(outcome => (outcome.comics ? [outcome.comics] : []));
  const scores = answered.map(comics => scoreRun(evalCase, comics));
  const { listOverlap, groupAgreement } = stability(answered);
  const wrong = new Map<string, WrongGroup>();
  scores.flatMap(score => score.wrongGroups).forEach(w => wrong.set(`${w.title}|${w.got}`, w));

  return {
    id: evalCase.id,
    query: evalCase.query,
    runs: outcomes.length,
    formatFailures: outcomes.filter(outcome => outcome.failure === 'format').length,
    errors: outcomes.filter(outcome => outcome.failure === 'error').length,
    recall: average(scores.map(score => score.recall)),
    groupAccuracy: average(scores.map(score => score.groupAccuracy)),
    forbiddenFound: scores.reduce((sum, score) => sum + score.forbiddenFound.length, 0),
    nonStorylineGrouped: scores.reduce((sum, score) => sum + score.nonStorylineGrouped.length, 0),
    duplicates: scores.reduce((sum, score) => sum + score.duplicates.length, 0),
    listOverlap,
    groupAgreement,
    inputTokens: outcomes.reduce((sum, outcome) => sum + (outcome.inputTokens ?? 0), 0),
    outputTokens: outcomes.reduce((sum, outcome) => sum + (outcome.outputTokens ?? 0), 0),
    missing: [...new Set(scores.flatMap(score => score.missing))],
    wrongGroups: [...wrong.values()],
  };
};

const shareSchema = z.number().min(0).max(1).nullable();
const countSchema = z.number().int().min(0);

/** The whole run, as saved to evals/search/results and compared with the last one */
export const evalSummarySchema = z.object({
  model: z.string(),
  promptVersion: z.number().int(),
  runsPerCase: countSchema,
  cases: countSchema,
  recall: shareSchema,
  groupAccuracy: shareSchema,
  listOverlap: shareSchema,
  groupAgreement: shareSchema,
  formatFailures: countSchema,
  errors: countSchema,
  forbiddenFound: countSchema,
  nonStorylineGrouped: countSchema,
  duplicates: countSchema,
  inputTokens: countSchema,
  outputTokens: countSchema,
});

export type EvalSummary = z.infer<typeof evalSummarySchema>;

export const summarize = (model: string, promptVersion: number, runsPerCase: number, results: CaseResult[]): EvalSummary => {
  const total = (pick: (result: CaseResult) => number) => results.reduce((sum, result) => sum + pick(result), 0);
  return {
    model,
    promptVersion,
    runsPerCase,
    cases: results.length,
    recall: average(results.map(r => r.recall)),
    groupAccuracy: average(results.map(r => r.groupAccuracy)),
    listOverlap: average(results.map(r => r.listOverlap)),
    groupAgreement: average(results.map(r => r.groupAgreement)),
    formatFailures: total(r => r.formatFailures),
    errors: total(r => r.errors),
    forbiddenFound: total(r => r.forbiddenFound),
    nonStorylineGrouped: total(r => r.nonStorylineGrouped),
    duplicates: total(r => r.duplicates),
    inputTokens: total(r => r.inputTokens),
    outputTokens: total(r => r.outputTokens),
  };
};

const percent = (value: number | null): string => (value === null ? '—' : `${Math.round(value * 100)}%`);

/** "recall 91% → 94%" lines for the measures that changed since the last saved run */
export const compareSummaries = (previous: EvalSummary, current: EvalSummary): string[] => {
  const shares: Array<[string, number | null, number | null]> = [
    ['recall', previous.recall, current.recall],
    ['grouping accuracy', previous.groupAccuracy, current.groupAccuracy],
    ['list overlap between runs', previous.listOverlap, current.listOverlap],
    ['same group every run', previous.groupAgreement, current.groupAgreement],
  ];
  const counts: Array<[string, number, number]> = [
    ['unusable replies', previous.formatFailures, current.formatFailures],
    ['failed requests', previous.errors, current.errors],
    ['must-not-appear issues found', previous.forbiddenFound, current.forbiddenFound],
    ['non-storyline comics grouped', previous.nonStorylineGrouped, current.nonStorylineGrouped],
    ['duplicates', previous.duplicates, current.duplicates],
  ];
  return [
    ...shares.filter(([, a, b]) => percent(a) !== percent(b)).map(([name, a, b]) => `${name}: ${percent(a)} → ${percent(b)}`),
    ...counts.filter(([, a, b]) => a !== b).map(([name, a, b]) => `${name}: ${a} → ${b}`),
  ];
};

export const formatPercent = percent;