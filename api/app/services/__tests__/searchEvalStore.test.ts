/// <reference types="jest" />
const query = jest.fn();
jest.mock('../../models', () => ({ __esModule: true, default: { sequelize: { query: (...args: string[]) => query(...args) } } }));

import { evalRunResults, listEvalRuns, ranAtFromFileName, saveEvalRun } from '../searchEvalStore';
import { isAdmin } from '../../middleware/admin';
import type { CaseResult, EvalSummary } from '../searchEval';

const summary: EvalSummary = {
  model: 'claude-haiku-5-5', promptVersion: 2, runsPerCase: 3, cases: 1,
  recall: 0.84, groupAccuracy: 0.9, listOverlap: 0.39, groupAgreement: null,
  formatFailures: 1, errors: 0, forbiddenFound: 0, nonStorylineGrouped: 0, duplicates: 6,
  inputTokens: 9990, outputTokens: 98540,
};
const caseResult: CaseResult = {
  id: 'knightfall', query: 'Knightfall', runs: 3, formatFailures: 0, errors: 0, recall: 1, groupAccuracy: null,
  forbiddenFound: 0, nonStorylineGrouped: 0, duplicates: 0, listOverlap: 0.5, groupAgreement: 1,
  inputTokens: 1665, outputTokens: 16000, missing: ['Batman #497'],
  wrongGroups: [{ title: 'Batman #497', expected: 'Main story', got: 'Related' }],
};

beforeEach(() => query.mockReset());

describe('saveEvalRun', () => {
  it('stores the run with its file name, and says whether it was new', async () => {
    query.mockResolvedValueOnce([{ id: 1 }]).mockResolvedValueOnce([]);
    const run = { fileName: 'a.json', ranAt: new Date('2026-12-01T15:43:21Z'), summary, results: [caseResult] };

    expect(await saveEvalRun(run)).toBe(true);
    expect(await saveEvalRun(run)).toBe(false);

    const [sql, options] = query.mock.calls[0];
    expect(sql).toContain('ON CONFLICT ("fileName") DO NOTHING');
    expect(options.replacements).toMatchObject({ fileName: 'a.json', model: 'claude-haiku-5-5', promptVersion: 2, ranAt: '2026-12-01T15:43:21.000Z' });
    expect(JSON.parse(options.replacements.results)).toEqual([caseResult]);
  });
});

describe('listEvalRuns', () => {
  it('reads each run, and leaves out one whose summary does not check out', async () => {
    query.mockResolvedValue([
      { id: '2', fileName: 'b.json', createdAt: new Date('2026-12-02T10:00:00Z'), summary },
      { id: 1, fileName: 'a.json', createdAt: '2026-12-01T15:43:21.000Z', summary: { recall: 'high' } },
    ]);

    const runs = await listEvalRuns(10);

    expect(runs).toEqual([{ id: 2, fileName: 'b.json', createdAt: '2026-12-02T10:00:00.000Z', summary }]);
    expect(query.mock.calls[0][1].replacements).toEqual({ limit: 10 });
  });
});

describe('evalRunResults', () => {
  it('gives the run\'s searches, or null when there is no such run', async () => {
    query.mockResolvedValueOnce([{ results: [caseResult] }]).mockResolvedValueOnce([]);

    expect(await evalRunResults(7)).toEqual([caseResult]);
    expect(await evalRunResults(8)).toBeNull();
  });
});

describe('ranAtFromFileName', () => {
  it('reads the date the eval wrote into the file name', () => {
    expect(ranAtFromFileName('2026-12-01-15-43-21-v2-claude-haiku-5-5.json')?.toISOString()).toBe('2026-12-01T15:43:21.000Z');
    expect(ranAtFromFileName('notes.json')).toBeNull();
  });
});

describe('isAdmin', () => {
  it('only counts ids listed in ADMIN_USER_IDS, ignoring spaces and empty entries', () => {
    const env = { ADMIN_USER_IDS: ' owner-1 ,, owner-2 ' };
    expect(isAdmin('owner-1', env)).toBe(true);
    expect(isAdmin('owner-2', env)).toBe(true);
    expect(isAdmin('owner', env)).toBe(false);
    expect(isAdmin(undefined, env)).toBe(false);
    expect(isAdmin('owner-1', {})).toBe(false);
  });
});