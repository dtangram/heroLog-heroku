/// <reference types="jest" />
const query = jest.fn();
jest.mock('../../models', () => ({ __esModule: true, default: { sequelize: { query: (...args: [string, object]) => query(...args) } } }));

import { normalizeQuery, readSearchResults, saveSearchResults, searchCacheKey } from '../searchCache';

beforeEach(() => {
  query.mockReset();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('searchCacheKey', () => {
  it('treats spacing and capitals as the same search', () => {
    expect(normalizeQuery('  Knightfall   SAGA ')).toBe('knightfall saga');
    expect(searchCacheKey('Knightfall saga', 2, 'claude-haiku-5-5')).toBe(searchCacheKey(' knightfall  Saga', 2, 'claude-haiku-5-5'));
  });

  it('changes with the prompt version or the model', () => {
    const key = searchCacheKey('Knightfall saga', 2, 'claude-haiku-5-5');
    expect(searchCacheKey('Knightfall saga', 3, 'claude-haiku-5-5')).not.toBe(key);
    expect(searchCacheKey('Knightfall saga', 2, 'claude-sonnet-5-5')).not.toBe(key);
  });
});

describe('readSearchResults', () => {
  it('gives the saved list', async () => {
    query.mockResolvedValue([{ results: [{ title: 'Batman #497', group: 'Main story' }] }]);
    expect(await readSearchResults('k')).toEqual([{ title: 'Batman #497', group: 'Main story' }]);
  });

  it('gives null when nothing recent is saved', async () => {
    query.mockResolvedValue([]);
    expect(await readSearchResults('k')).toBeNull();
  });

  it('gives null instead of failing when the table can\'t be read', async () => {
    query.mockRejectedValue(new Error('relation "SearchResults" does not exist'));
    expect(await readSearchResults('k')).toBeNull();
  });
});

describe('saveSearchResults', () => {
  it('saves the list and clears out expired ones', async () => {
    query.mockResolvedValue(0);
    await saveSearchResults('k', '[{"title":"Batman #497"}]');
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][1]).toMatchObject({ replacements: { key: 'k', results: '[{"title":"Batman #497"}]' } });
  });

  it('never fails the search when saving fails', async () => {
    query.mockRejectedValue(new Error('connection lost'));
    await expect(saveSearchResults('k', '[]')).resolves.toBeUndefined();
  });
});