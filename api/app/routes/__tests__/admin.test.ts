/// <reference types="jest" />
import express, { NextFunction, Response } from 'express';
import request from 'supertest';
import type { AuthRequest } from '../../middleware/auth';
import type { EvalRunRow } from '../../services/searchEvalStore';
import type { CaseResult, EvalSummary } from '../../services/searchEval';
import type { SearchSummaryRow } from '../../services/searchMetrics';

// Signed in as whoever the test names in x-test-user; a guest when it says "guest"
jest.mock('../../middleware/auth', () => ({
  requireAccount: (req: AuthRequest, res: Response, next: NextFunction) => {
    const who = req.header('x-test-user');
    if (!who || who === 'guest') {
      res.status(401).json({ success: false, error: 'Please sign in to continue.' });
      return;
    }
    req.user = { id: who };
    next();
  },
}));

const listEvalRuns = jest.fn();
const evalRunResults = jest.fn();
jest.mock('../../services/searchEvalStore', () => ({
  listEvalRuns: () => listEvalRuns(),
  evalRunResults: (id: number) => evalRunResults(id),
}));

const summarizeSearchCalls = jest.fn();
jest.mock('../../services/searchMetrics', () => ({
  ...jest.requireActual('../../services/searchMetrics'),
  summarizeSearchCalls: (days: number) => summarizeSearchCalls(days),
}));

import adminRouter from '../admin';

const app = express();
app.use('/api/admin', adminRouter);

const summary: EvalSummary = {
  model: 'claude-haiku-5-5', promptVersion: 2, runsPerCase: 3, cases: 6,
  recall: 0.84, groupAccuracy: 0.9, listOverlap: 0.39, groupAgreement: 0.84,
  formatFailures: 1, errors: 0, forbiddenFound: 0, nonStorylineGrouped: 0, duplicates: 6,
  inputTokens: 9990, outputTokens: 98540,
};
const run: EvalRunRow = { id: 7, fileName: '2026-12-01-15-43-21-v2-claude-haiku-5-5.json', createdAt: '2026-12-01T15:43:21.000Z', summary };
const caseResult: CaseResult = {
  id: 'knightfall', query: 'Knightfall', runs: 3, formatFailures: 0, errors: 0, recall: 1, groupAccuracy: 1,
  forbiddenFound: 0, nonStorylineGrouped: 0, duplicates: 0, listOverlap: 0.5, groupAgreement: 1,
  inputTokens: 1665, outputTokens: 16000, missing: [], wrongGroups: [],
};
const calls: SearchSummaryRow = {
  model: 'claude-haiku-5-5', promptVersion: 2, searches: 10, cachedSearches: 6, medianMs: 21000, p95Ms: 29000,
  avgInputTokens: 557, avgOutputTokens: 5500, inputTokens: 2228, outputTokens: 22000,
  partialReplies: 0, emptyReplies: 0, invalidReplies: 0, errors: 0,
};

const ENV = process.env;

beforeEach(() => {
  process.env = { ...ENV, ADMIN_USER_IDS: 'owner-1, owner-2' };
  delete process.env.SEARCH_INPUT_USD_PER_MTOK;
  delete process.env.SEARCH_OUTPUT_USD_PER_MTOK;
  listEvalRuns.mockReset().mockResolvedValue([run]);
  evalRunResults.mockReset().mockResolvedValue([caseResult]);
  summarizeSearchCalls.mockReset().mockResolvedValue([calls]);
});

afterAll(() => { process.env = ENV; });

describe('GET /admin/access', () => {
  it('tells an admin to show the admin links', async () => {
    const res = await request(app).get('/api/admin/access').set('x-test-user', 'owner-2');
    expect(res.body).toEqual({ success: true, isAdmin: true });
  });

  it('tells anyone else not to', async () => {
    const res = await request(app).get('/api/admin/access').set('x-test-user', 'collector-9');
    expect(res.body).toEqual({ success: true, isAdmin: false });
  });
});

describe('GET /admin/search-quality', () => {
  it('gives an admin the eval runs, the latest run\'s searches and the real-world numbers', async () => {
    const res = await request(app).get('/api/admin/search-quality').set('x-test-user', 'owner-1');

    expect(res.status).toBe(200);
    expect(res.body.runs).toEqual([run]);
    expect(evalRunResults).toHaveBeenCalledWith(7);
    expect(res.body.latestResults).toEqual([caseResult]);
    expect(res.body.searchCalls).toEqual([{ ...calls, costUsd: null }]);
    expect(res.body.searchCallDays).toBe(30);
    expect(summarizeSearchCalls).toHaveBeenCalledWith(30);
  });

  it('estimates the cost when the prices are set', async () => {
    process.env.SEARCH_INPUT_USD_PER_MTOK = '0.10';
    process.env.SEARCH_OUTPUT_USD_PER_MTOK = '0.50';

    const res = await request(app).get('/api/admin/search-quality').set('x-test-user', 'owner-1');

    expect(res.body.searchCalls[0].costUsd).toBeCloseTo((2228 * 0.1 + 22000 * 0.5) / 1_000_000);
  });

  it('answers as if the page did not exist for anyone else, without reading anything', async () => {
    const res = await request(app).get('/api/admin/search-quality').set('x-test-user', 'collector-9');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ success: false, error: 'Not found' });
    expect(listEvalRuns).not.toHaveBeenCalled();
    expect(summarizeSearchCalls).not.toHaveBeenCalled();
  });

  it('is not for guests', async () => {
    const res = await request(app).get('/api/admin/search-quality').set('x-test-user', 'guest');
    expect(res.status).toBe(401);
  });

  it('is for nobody when ADMIN_USER_IDS is not set', async () => {
    delete process.env.ADMIN_USER_IDS;
    const res = await request(app).get('/api/admin/search-quality').set('x-test-user', 'owner-1');
    expect(res.status).toBe(404);
  });

  it('works before any eval has run', async () => {
    listEvalRuns.mockResolvedValue([]);
    const res = await request(app).get('/api/admin/search-quality').set('x-test-user', 'owner-1');

    expect(res.body.runs).toEqual([]);
    expect(res.body.latestResults).toEqual([]);
    expect(evalRunResults).not.toHaveBeenCalled();
  });

  it('says so when the data cannot be read', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    listEvalRuns.mockRejectedValue(new Error('relation "SearchEvalRuns" does not exist'));

    const res = await request(app).get('/api/admin/search-quality').set('x-test-user', 'owner-1');

    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Search quality could not be loaded');
  });
});