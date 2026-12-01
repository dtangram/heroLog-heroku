import { AxiosError, AxiosHeaders } from 'axios';
import { fireEvent, render, screen, within } from '../../test-utils';
import SearchQuality, { historyCsv } from '.';
import API from '../../API';

jest.mock('../../API');

const summary = (overrides: object = {}) => ({
  model: 'claude-haiku-5-5',
  promptVersion: 2,
  runsPerCase: 3,
  cases: 12,
  recall: 0.84,
  groupAccuracy: 0.9,
  listOverlap: 0.39,
  groupAgreement: 0.84,
  formatFailures: 1,
  errors: 0,
  forbiddenFound: 0,
  nonStorylineGrouped: 0,
  duplicates: 6,
  inputTokens: 40000,
  outputTokens: 98540,
  ...overrides,
});

const run = (id: number, createdAt: string, overrides: object = {}) => ({
  id,
  fileName: `${createdAt}.json`,
  createdAt,
  summary: summary(overrides),
});

const deathInTheFamily = {
  id: 'death-in-the-family',
  query: 'Death in the Family',
  runs: 3,
  formatFailures: 0,
  errors: 0,
  recall: 0.75,
  groupAccuracy: 1,
  groupAgreement: 1,
  listOverlap: 0.5,
  forbiddenFound: 0,
  nonStorylineGrouped: 0,
  duplicates: 0,
  inputTokens: 3000,
  outputTokens: 8000,
  missing: ['Batman #429'],
  wrongGroups: [{ title: 'Batman #426', expected: 'Main story', got: 'Related' }],
};

const searchCall = {
  model: 'claude-haiku-5-5',
  promptVersion: 2,
  searches: 40,
  cachedSearches: 30,
  inputTokens: 20000,
  outputTokens: 50000,
  medianMs: 12400,
  p95Ms: 24000,
  avgInputTokens: 2000,
  avgOutputTokens: 5000,
  partialReplies: 1,
  emptyReplies: 0,
  invalidReplies: 0,
  errors: 1,
  costUsd: 0.03,
};

const report = (overrides: object = {}) => ({
  success: true,
  runs: [run(2, '2026-12-01T15:43:21.000Z'), run(1, '2026-11-20T10:00:00.000Z', { recall: 0.8, listOverlap: 0.45 })],
  latestResults: [deathInTheFamily],
  searchCalls: [searchCall],
  searchCallDays: 30,
  ...overrides,
});

const httpError = (status: number) =>
  new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: {},
  });

describe('SearchQuality', () => {
  beforeEach(() => {
    window.scrollTo = jest.fn();
    jest.clearAllMocks();
  });

  it('says it is loading', () => {
    (API.get as jest.Mock).mockImplementation(() => new Promise(() => {}));
    render(<SearchQuality />);

    expect(screen.getByRole('heading', { level: 1, name: 'Search Quality' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/loading search quality/i);
  });

  it('shows the latest scores with the change since the run before', async () => {
    (API.get as jest.Mock).mockResolvedValue(report());
    render(<SearchQuality />);

    const latest = await screen.findByRole('article', { name: 'Latest eval' });
    expect(API.get).toHaveBeenCalledWith('/admin/search-quality');
    expect(latest).toHaveTextContent(/claude-haiku-5-5 · prompt v2 · 12 searches × 3 runs/);

    const recall = within(latest).getByText('Recall').closest('li');
    expect(recall).toHaveTextContent('84%');
    expect(recall).toHaveTextContent('+4 pts');
    expect(within(latest).getByText('Grouping').closest('li')).toHaveTextContent('No change');
    expect(within(latest).getByText('List overlap').closest('li')).toHaveTextContent('−6 pts');

    const problems = within(latest).getByRole('list', { name: /problems in the latest eval/i });
    expect(problems).toHaveTextContent('1 Unusable replies');
    expect(problems).toHaveTextContent('6 Duplicates');
    expect(problems).toHaveTextContent('98,540 Output tokens');
  });

  it('lists each test search with what it missed or grouped wrong', async () => {
    (API.get as jest.Mock).mockResolvedValue(report());
    render(<SearchQuality />);

    const row = (await screen.findByRole('rowheader', { name: 'Death in the Family' })).closest('tr');
    expect(row).toHaveTextContent('75%');
    expect(row).toHaveTextContent('Missed Batman #429');
    expect(row).toHaveTextContent('Batman #426: Related, not Main story');
  });

  it('shows real searches with their cost, or asks for prices', async () => {
    (API.get as jest.Mock).mockResolvedValue(
      report({ searchCalls: [searchCall, { ...searchCall, promptVersion: 1, costUsd: null }] })
    );
    render(<SearchQuality />);

    const real = await screen.findByRole('article', { name: 'Real searches, last 30 days' });
    const [, v2, v1] = within(real).getAllByRole('row');
    expect(v2).toHaveTextContent('75%');
    expect(v2).toHaveTextContent('12.4s');
    expect(v2).toHaveTextContent('24.0s');
    expect(v2).toHaveTextContent('$0.03');
    expect(v1).toHaveTextContent('Set prices');
  });

  it('explains how to add a first eval run', async () => {
    (API.get as jest.Mock).mockResolvedValue(report({ runs: [], latestResults: [], searchCalls: [] }));
    render(<SearchQuality />);

    expect(await screen.findByText(/no eval runs yet/i)).toHaveTextContent('npm run eval:search');
    expect(screen.getByText(/no searches in the last 30 days/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /download csv/i })).not.toBeInTheDocument();
  });

  it("says the page isn't available to anyone who isn't an admin", async () => {
    (API.get as jest.Mock).mockRejectedValue(httpError(404));
    render(<SearchQuality />);

    expect(await screen.findByText(/this page isn't available/i)).toBeInTheDocument();
    expect(screen.queryByText(/only you can see this page/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
  });

  it('offers to try again when loading fails', async () => {
    (API.get as jest.Mock).mockRejectedValueOnce(httpError(500)).mockResolvedValueOnce(report());
    render(<SearchQuality />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be loaded/i);
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));

    expect(await screen.findByRole('article', { name: 'Latest eval' })).toBeInTheDocument();
  });
});

describe('historyCsv', () => {
  it('has a header row and one row per run, with quotes escaped', () => {
    const csv = historyCsv([run(1, '2026-12-01T15:43:21.000Z', { model: 'model "x"' })]).split('\n');

    expect(csv).toHaveLength(2);
    expect(csv[0]).toMatch(/^"Ran","Model","Prompt"/);
    expect(csv[1]).toContain('"model ""x"""');
    expect(csv[1]).toContain('"84%"');
  });
});