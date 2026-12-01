import React, { useCallback, useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import { BeatLoader } from 'react-spinners';
import { z } from 'zod';
import API from '../../API';
import styles from './styles.module.css';

const share = z.number().nullable();

const summarySchema = z.object({
  model: z.string(),
  promptVersion: z.number(),
  runsPerCase: z.number(),
  cases: z.number(),
  recall: share,
  groupAccuracy: share,
  listOverlap: share,
  groupAgreement: share,
  formatFailures: z.number(),
  errors: z.number(),
  forbiddenFound: z.number(),
  nonStorylineGrouped: z.number(),
  duplicates: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
});

const runSchema = z.object({
  id: z.number(),
  fileName: z.string(),
  createdAt: z.string(),
  summary: summarySchema,
});

const caseSchema = z.object({
  id: z.string(),
  query: z.string(),
  runs: z.number(),
  formatFailures: z.number(),
  errors: z.number(),
  recall: share,
  groupAccuracy: share,
  groupAgreement: share,
  listOverlap: share,
  forbiddenFound: z.number(),
  nonStorylineGrouped: z.number(),
  duplicates: z.number(),
  missing: z.array(z.string()),
  wrongGroups: z.array(z.object({ title: z.string(), expected: z.string(), got: z.string() })),
});

const callsSchema = z.object({
  model: z.string(),
  promptVersion: z.number(),
  searches: z.number(),
  cachedSearches: z.number(),
  medianMs: z.number().nullable(),
  p95Ms: z.number().nullable(),
  avgOutputTokens: z.number().nullable(),
  partialReplies: z.number(),
  emptyReplies: z.number(),
  invalidReplies: z.number(),
  errors: z.number(),
  costUsd: z.number().nullable(),
});

const replySchema = z.object({
  runs: z.array(runSchema),
  latestResults: z.array(caseSchema),
  searchCalls: z.array(callsSchema),
  searchCallDays: z.number(),
});

type Report = z.infer<typeof replySchema>;
type EvalRun = z.infer<typeof runSchema>;
type ShareKey = 'recall' | 'groupAccuracy' | 'groupAgreement' | 'listOverlap';
type ProblemKey = 'formatFailures' | 'errors' | 'forbiddenFound' | 'nonStorylineGrouped' | 'duplicates';

/** The four scores shown as cards, best when high */
const SCORES: Array<[ShareKey, string, string]> = [
  ['recall', 'Recall', 'Key issues found'],
  ['groupAccuracy', 'Grouping', 'Issues in the right group'],
  ['groupAgreement', 'Same group', 'Same group on every run'],
  ['listOverlap', 'List overlap', 'Same comics on every run'],
];

/** Counts where any number above zero is a problem */
const PROBLEMS: Array<[ProblemKey, string]> = [
  ['formatFailures', 'Unusable replies'],
  ['errors', 'Failed requests'],
  ['forbiddenFound', 'Made-up issues'],
  ['nonStorylineGrouped', 'Non-storylines grouped'],
  ['duplicates', 'Duplicates'],
];

const percent = (value: number | null) => (value === null ? '–' : `${Math.round(value * 100)}%`);
const number = (value: number | null) => (value === null ? '–' : Math.round(value).toLocaleString('en-US'));
const seconds = (ms: number | null) => (ms === null ? '–' : `${(ms / 1000).toFixed(1)}s`);
const dollars = (value: number | null) => (value === null ? 'Set prices' : `$${value.toFixed(2)}`);
const ranOn = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });

/** "+3 pts" / "−2 pts" against the run before, or nothing when either is missing */
const change = (now: number | null, before: number | null | undefined) => {
  if (now === null || before === null || before === undefined) return '';
  const points = Math.round((now - before) * 100);
  if (points === 0) return 'No change';
  return `${points > 0 ? '+' : '−'}${Math.abs(points)} ${Math.abs(points) === 1 ? 'pt' : 'pts'}`;
};

const CSV_COLUMNS: Array<[string, (run: EvalRun) => string | number]> = [
  ['Ran', run => run.createdAt],
  ['Model', run => run.summary.model],
  ['Prompt', run => run.summary.promptVersion],
  ['Runs per search', run => run.summary.runsPerCase],
  ['Recall', run => percent(run.summary.recall)],
  ['Grouping', run => percent(run.summary.groupAccuracy)],
  ['Same group', run => percent(run.summary.groupAgreement)],
  ['List overlap', run => percent(run.summary.listOverlap)],
  ['Unusable replies', run => run.summary.formatFailures],
  ['Failed requests', run => run.summary.errors],
  ['Made-up issues', run => run.summary.forbiddenFound],
  ['Duplicates', run => run.summary.duplicates],
  ['Output tokens', run => run.summary.outputTokens],
];

const csvCell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;

/** The eval history as a CSV file, built in the browser */
export const historyCsv = (runs: EvalRun[]) =>
  [CSV_COLUMNS.map(([title]) => title), ...runs.map(run => CSV_COLUMNS.map(([, pick]) => pick(run)))]
    .map(row => row.map(csvCell).join(','))
    .join('\n');

const downloadCsv = (runs: EvalRun[]) => {
  const url = URL.createObjectURL(new Blob([historyCsv(runs)], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'search-quality-history.csv';
  link.click();
  URL.revokeObjectURL(url);
};

/** The intro only shows to admins, so the page says nothing to anyone else */
const PageTitle = ({ showIntro }: { showIntro: boolean }) => (
  <>
    <h1>
      Search Quality
      <figure className={styles.graphic} aria-hidden="true" />
    </h1>
    {showIntro && (
      <p className={styles.intro}>
        How well Claude finds comics: test searches with known answers, and the real searches people ran.
        Only you can see this page.
      </p>
    )}
  </>
);

type LoadState = 'loading' | 'ready' | 'failed' | 'notAvailable';

const SearchQuality: React.FC = () => {
  const [report, setReport] = useState<Report | null>(null);
  const [state, setState] = useState<LoadState>('loading');

  const load = useCallback(async () => {
    setState('loading');
    try {
      const reply = replySchema.safeParse(await API.get('/admin/search-quality'));
      if (reply.success) {
        setReport(reply.data);
        setState('ready');
      } else {
        setState('failed');
      }
    } catch (error) {
      setState(isAxiosError(error) && error.response?.status === 404 ? 'notAvailable' : 'failed');
    }
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    load();
  }, [load]);

  const body = () => {
    if (state === 'loading') {
      return (
        <p className={styles.status} role="status">
          <BeatLoader size={8} color="#770422" aria-hidden="true" />
          <span>Loading search quality…</span>
        </p>
      );
    }
    if (state === 'notAvailable') {
      return (
        <aside className={styles.notice}>
          <p>This page isn&apos;t available.</p>
        </aside>
      );
    }
    if (state === 'failed' || !report) {
      return (
        <aside className={styles.notice} role="alert">
          <p>Search quality could not be loaded.</p>
          <button type="button" className={styles.button} onClick={load}>
            Try again
          </button>
        </aside>
      );
    }

    const [latest, previous] = report.runs;

    return (
      <>
        <article className={styles.section} aria-labelledby="latestEval">
          <h2 id="latestEval">Latest eval</h2>
          {latest ? (
            <>
              <p className={styles.meta}>
                {ranOn(latest.createdAt)} · {latest.summary.model} · prompt v{latest.summary.promptVersion} ·{' '}
                {latest.summary.cases} searches × {latest.summary.runsPerCase} runs
              </p>
              <ul className={styles.scores}>
                {SCORES.map(([key, label, detail]) => (
                  <li key={key} className={styles.scoreCard}>
                    <strong className={styles.scoreNumber}>{percent(latest.summary[key])}</strong>
                    <span className={styles.scoreLabel}>{label}</span>
                    <span className={styles.scoreDetail}>{detail}</span>
                    {previous && (
                      <span className={styles.scoreDetail}>
                        {change(latest.summary[key], previous.summary[key]) || 'No earlier score'}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              <ul className={styles.problems} aria-label="Problems in the latest eval">
                {PROBLEMS.map(([key, label]) => (
                  <li key={key} className={latest.summary[key] ? styles.problem : undefined}>
                    <strong>{latest.summary[key]}</strong> {label}
                  </li>
                ))}
                <li>
                  <strong>{number(latest.summary.outputTokens)}</strong> Output tokens
                </li>
              </ul>
            </>
          ) : (
            <p className={styles.meta}>
              No eval runs yet. Run <code>npm run eval:search</code> in the api folder, or{' '}
              <code>npm run eval:search:import</code> to load earlier results.
            </p>
          )}
        </article>

        {report.latestResults.length > 0 && (
          <article className={styles.section} aria-labelledby="bySearch">
            <h2 id="bySearch">By search</h2>
            <section className={styles.tableScroll} tabIndex={0} aria-label="By search table">
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Search</th>
                    <th scope="col">Recall</th>
                    <th scope="col">Grouping</th>
                    <th scope="col">Same group</th>
                    <th scope="col">Overlap</th>
                    <th scope="col">What to look at</th>
                  </tr>
                </thead>
                <tbody>
                  {report.latestResults.map(result => {
                    const notes = [
                      result.missing.length ? `Missed ${result.missing.join(', ')}` : '',
                      ...result.wrongGroups.map(wrong => `${wrong.title}: ${wrong.got}, not ${wrong.expected}`),
                      result.formatFailures ? `${result.formatFailures} unusable` : '',
                      result.errors ? `${result.errors} failed` : '',
                      result.forbiddenFound ? `${result.forbiddenFound} made-up` : '',
                      result.duplicates ? `${result.duplicates} duplicate${result.duplicates === 1 ? '' : 's'}` : '',
                    ].filter(Boolean);
                    return (
                      <tr key={result.id}>
                        <th scope="row">{result.query}</th>
                        <td>{percent(result.recall)}</td>
                        <td>{percent(result.groupAccuracy)}</td>
                        <td>{percent(result.groupAgreement)}</td>
                        <td>{percent(result.listOverlap)}</td>
                        <td>
                          {notes.length ? (
                            <ul className={styles.notes}>
                              {notes.map(note => (
                                <li key={note}>{note}</li>
                              ))}
                            </ul>
                          ) : (
                            'Nothing'
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          </article>
        )}

        {report.runs.length > 0 && (
          <article className={styles.section} aria-labelledby="evalHistory">
            <h2 id="evalHistory">History</h2>
            <section className={styles.tableScroll} tabIndex={0} aria-label="History table">
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Ran</th>
                    <th scope="col">Model · prompt</th>
                    <th scope="col">Recall</th>
                    <th scope="col">Grouping</th>
                    <th scope="col">Same group</th>
                    <th scope="col">Overlap</th>
                    <th scope="col">Problems</th>
                    <th scope="col">Output tokens</th>
                  </tr>
                </thead>
                <tbody>
                  {report.runs.map(run => (
                    <tr key={run.id}>
                      <th scope="row">{ranOn(run.createdAt)}</th>
                      <td>
                        {run.summary.model} · v{run.summary.promptVersion}
                      </td>
                      <td>{percent(run.summary.recall)}</td>
                      <td>{percent(run.summary.groupAccuracy)}</td>
                      <td>{percent(run.summary.groupAgreement)}</td>
                      <td>{percent(run.summary.listOverlap)}</td>
                      <td>{PROBLEMS.reduce((sum, [key]) => sum + run.summary[key], 0)}</td>
                      <td>{number(run.summary.outputTokens)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <button type="button" className={styles.button} onClick={() => downloadCsv(report.runs)}>
              Download CSV
            </button>
          </article>
        )}

        <article className={styles.section} aria-labelledby="realSearches">
          <h2 id="realSearches">Real searches, last {report.searchCallDays} days</h2>
          {report.searchCalls.length ? (
            <section className={styles.tableScroll} tabIndex={0} aria-label="Real searches table">
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Model · prompt</th>
                    <th scope="col">Searches</th>
                    <th scope="col">From saved lists</th>
                    <th scope="col">Median time</th>
                    <th scope="col">Slowest 5%</th>
                    <th scope="col">Tokens per answer</th>
                    <th scope="col">Problems</th>
                    <th scope="col">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {report.searchCalls.map(row => (
                    <tr key={`${row.model}-${row.promptVersion}`}>
                      <th scope="row">
                        {row.model} · v{row.promptVersion}
                      </th>
                      <td>{number(row.searches)}</td>
                      <td>{percent(row.searches ? row.cachedSearches / row.searches : null)}</td>
                      <td>{seconds(row.medianMs)}</td>
                      <td>{seconds(row.p95Ms)}</td>
                      <td>{number(row.avgOutputTokens)}</td>
                      <td>{row.partialReplies + row.emptyReplies + row.invalidReplies + row.errors}</td>
                      <td>{dollars(row.costUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : (
            <p className={styles.meta}>No searches in the last {report.searchCallDays} days.</p>
          )}
        </article>
      </>
    );
  };

  return (
    <article className={styles.cbWrap}>
      <PageTitle showIntro={state === 'ready'} />
      <article className={styles.container} aria-busy={state === 'loading'}>
        {body()}
      </article>
    </article>
  );
};

export default SearchQuality;