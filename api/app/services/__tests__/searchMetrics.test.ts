/// <reference types="jest" />
const query = jest.fn();
jest.mock('../../models', () => ({ __esModule: true, default: { sequelize: { query: (...args: string[]) => query(...args) } } }));

import { recordSearchCall, summarizeSearchCalls, tokenCost, tokenPrices } from '../searchMetrics';
import type { SearchCall } from '../searchMetrics';

const call: SearchCall = {
  query: '  KNIGHTFALL   Saga ',
  model: 'claude-haiku-5-5',
  promptVersion: 2,
  cached: false,
  durationMs: 4200,
  inputTokens: 850,
  outputTokens: 2400,
  resultCount: 38,
  outcome: 'ok',
};

beforeEach(() => {
  query.mockReset().mockResolvedValue([]);
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

describe('recordSearchCall', () => {
  it('logs one line and stores the search as the cache sees it, then clears out old rows', async () => {
    await recordSearchCall(call);

    const logged = JSON.parse(String((console.log as jest.Mock).mock.calls[0][0]));
    expect(logged).toMatchObject({ event: 'search_call', query: 'knightfall saga', inputTokens: 850, outcome: 'ok' });
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][0]).toContain('INSERT INTO "SearchCalls"');
    expect(query.mock.calls[0][1].replacements).toMatchObject({ query: 'knightfall saga', cached: false, durationMs: 4200 });
    expect(query.mock.calls[1][0]).toContain('DELETE FROM "SearchCalls"');
  });

  it('never throws, so a search still works when the table is missing', async () => {
    query.mockRejectedValue(new Error('relation "SearchCalls" does not exist'));

    await expect(recordSearchCall(call)).resolves.toBeUndefined();
    expect(console.warn).toHaveBeenCalled();
  });
});

describe('summarizeSearchCalls', () => {
  it('turns the numbers Postgres sends as text into numbers', async () => {
    query.mockResolvedValue([{
      model: 'claude-haiku-5-5', promptVersion: 2, searches: '10', cachedSearches: '6',
      medianMs: 3900, p95Ms: '7100.5', avgInputTokens: '850.0000', avgOutputTokens: '2400', inputTokens: '3400', outputTokens: '9600',
      partialReplies: '0', emptyReplies: '0', invalidReplies: '1', errors: '0',
    }]);

    const [row] = await summarizeSearchCalls(30);

    expect(row).toMatchObject({ searches: 10, cachedSearches: 6, p95Ms: 7100.5, avgInputTokens: 850, invalidReplies: 1 });
    expect(query.mock.calls[0][1].replacements).toEqual({ days: 30 });
  });

  it('keeps averages empty when every search came from a saved list', async () => {
    query.mockResolvedValue([{
      model: 'm', promptVersion: 2, searches: '3', cachedSearches: '3', medianMs: null, p95Ms: null,
      avgInputTokens: null, avgOutputTokens: null, inputTokens: '0', outputTokens: '0', partialReplies: '0', emptyReplies: '0', invalidReplies: '0', errors: '0',
    }]);

    const [row] = await summarizeSearchCalls(7);

    expect(row.medianMs).toBeNull();
    expect(row.avgInputTokens).toBeNull();
  });
});

describe('cost', () => {
  it('needs both prices before estimating', () => {
    expect(tokenPrices({ SEARCH_INPUT_USD_PER_MTOK: '1' })).toBeNull();
    expect(tokenPrices({ SEARCH_INPUT_USD_PER_MTOK: '1', SEARCH_OUTPUT_USD_PER_MTOK: 'free' })).toBeNull();
    expect(tokenPrices({ SEARCH_INPUT_USD_PER_MTOK: '1', SEARCH_OUTPUT_USD_PER_MTOK: '5' })).toEqual({ inputPerMillion: 1, outputPerMillion: 5 });
  });

  it('prices input and output tokens per million', () => {
    expect(tokenCost(1_000_000, 200_000, { inputPerMillion: 1, outputPerMillion: 5 })).toBeCloseTo(2);
  });
});