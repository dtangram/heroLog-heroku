/// <reference types="jest" />
import express, { NextFunction, Response } from 'express';
import request from 'supertest';
import type { AuthRequest } from '../../middleware/auth';
import type { SearchCall } from '../../services/searchMetrics';

const create = jest.fn();
const stream = jest.fn();
jest.mock('@anthropic-ai/sdk', () => jest.fn().mockImplementation(() => ({ messages: { create, stream } })));

const query = jest.fn();
jest.mock('pg', () => ({ Pool: jest.fn().mockImplementation(() => ({ query })) }));

// Saved lists: none saved unless a test says so
const readSearchResults = jest.fn();
const saveSearchResults = jest.fn();
jest.mock('../../services/searchCache', () => ({
  ...jest.requireActual('../../services/searchCache'),
  readSearchResults: (key: string) => readSearchResults(key),
  saveSearchResults: (key: string, json: string) => saveSearchResults(key, json),
}));

// Each search is recorded; the tests check what was recorded
const recordSearchCall = jest.fn();
jest.mock('../../services/searchMetrics', () => ({
  recordSearchCall: (call: SearchCall) => recordSearchCall(call),
}));

const embed = jest.fn();
jest.mock('openai', () => jest.fn().mockImplementation(() => ({ embeddings: { create: embed } })));

// Signed in as the owner of the collection being searched
jest.mock('../../middleware/auth', () => ({
  requireIdentity: (req: AuthRequest, _res: Response, next: NextFunction) => { req.user = { id: 'user-1' }; next(); },
}));
jest.mock('../../middleware/ownership', () => ({ ownsParam: () => (_req: AuthRequest, _res: Response, next: NextFunction) => next() }));

/** A result as Search sends it */
interface Result {
  title: string;
  already_owned?: boolean;
  group?: string;
}

import searchRouter from '../search';

const app = express();
app.use('/api/search', searchRouter);

const comics = JSON.stringify([
  { title: 'Batman #492', description: 'Knightfall begins.', publisher: 'DC Comics', year: '1993' },
  { title: 'Batman #497', description: 'Bane breaks Batman.', publisher: 'DC Comics', year: '1993' },
]);

// The reply a newer model can give: thinking first, then the answer
const thinkingFirst = {
  content: [{ type: 'thinking', thinking: '…', signature: 'x' }, { type: 'text', text: comics }],
  stop_reason: 'end_turn',
  usage: { input_tokens: 850, output_tokens: 2400 },
};

beforeEach(() => {
  create.mockReset();
  stream.mockReset();
  readSearchResults.mockReset().mockResolvedValue(null);
  recordSearchCall.mockReset().mockResolvedValue(undefined);
  saveSearchResults.mockReset().mockResolvedValue(undefined);
  query.mockReset().mockResolvedValue({ rows: [] });
  embed.mockReset().mockResolvedValue({ data: [{ embedding: [0.1, 0.2] }] });
});

/** A comic in the collection, as the collection query returns it */
const ownedComic = (id: string, cbTitle: string, comicIssue: string, comicBookCover: string | null = null) => ({
  id, cbTitle, comicIssue, comicBookCover, titleId: 'title-batman', publisherId: 'pub-dc', publisherName: 'DC',
});

it('All Comics shows the comics when the reply starts with a thinking block', async () => {
  create.mockResolvedValue(thinkingFirst);

  const res = await request(app).get('/api/search/search-all').query({ q: 'Knightfall saga' });

  expect(res.status).toBe(200);
  expect(res.body.results.map((r: Result) => r.title)).toEqual(['Batman #492', 'Batman #497']);
  expect(create.mock.calls[0][0].model).toBe('claude-haiku-5-5');
});

it('Find Missing shows only the comics in the list that are missing', async () => {
  create.mockResolvedValue(thinkingFirst);
  query.mockResolvedValue({ rows: [{ cbTitle: 'Batman', comicIssue: '497' }, { cbTitle: 'Batman', comicIssue: '49' }] });

  const res = await request(app).get('/api/search/search-missing/user-1').query({ q: 'Knightfall saga' });

  expect(res.status).toBe(200);
  // #497 is owned so it's left out; owning #49 doesn't hide #492
  expect(res.body.results.map((r: Result) => [r.title, r.already_owned])).toEqual([['Batman #492', false]]);
});

it('asks for the reading order and defines each group, with the group in the example', async () => {
  create.mockResolvedValue(thinkingFirst);

  await request(app).get('/api/search/search-all').query({ q: 'Knightfall saga' });

  const prompt = create.mock.calls[0][0].messages[0].content;
  expect(prompt).toContain('official reading order');
  expect(prompt).toContain('whatever series it ran in');
  expect(prompt).toContain('"group": "Main story"');
});

it('saves the first list and shows the saved one next time, without asking Claude again', async () => {
  create.mockResolvedValue(thinkingFirst);

  await request(app).get('/api/search/search-all').query({ q: 'Knightfall saga' });
  expect(saveSearchResults).toHaveBeenCalledTimes(1);
  const [key, json] = saveSearchResults.mock.calls[0];

  readSearchResults.mockResolvedValue(JSON.parse(json));
  create.mockReset();
  const again = await request(app).get('/api/search/search-all').query({ q: '  KNIGHTFALL   saga ' });

  expect(create).not.toHaveBeenCalled();
  expect(readSearchResults).toHaveBeenLastCalledWith(key);
  expect(again.body.results.map((r: Result) => r.title)).toEqual(['Batman #492', 'Batman #497']);
});

it('All Comics and Find Missing use the same saved list, so their groups agree', async () => {
  readSearchResults.mockResolvedValue([
    { title: 'Batman #497', group: 'Main story' },
    { title: 'Detective Comics #659', group: 'Main story' },
    { title: 'Robin #1', group: 'Tie-in' },
  ]);
  query.mockResolvedValue({ rows: [{ cbTitle: 'Batman', comicIssue: '497' }] });

  const all = await request(app).get('/api/search/search-all').query({ q: 'Knightfall saga' });
  const missing = await request(app).get('/api/search/search-missing/user-1').query({ q: 'Knightfall saga' });

  expect(create).not.toHaveBeenCalled();
  expect(all.body.results.map((r: Result) => [r.title, r.group])).toEqual([
    ['Batman #497', 'Main story'],
    ['Detective Comics #659', 'Main story'],
    ['Robin #1', 'Tie-in'],
  ]);
  expect(missing.body.results.map((r: Result) => [r.title, r.group])).toEqual([
    ['Detective Comics #659', 'Main story'],
    ['Robin #1', 'Tie-in'],
  ]);
  expect(missing.body.owned_counts).toEqual({ 'Main story': 1 });
});

it('does not save an empty answer, so the next search asks again', async () => {
  create.mockResolvedValue({ content: [{ type: 'text', text: '[]' }], stop_reason: 'end_turn' });

  await request(app).get('/api/search/search-all').query({ q: 'no such comic' });

  expect(saveSearchResults).not.toHaveBeenCalled();
});

it('Find Missing drops a comic Claude lists twice', async () => {
  create.mockResolvedValue({
    content: [{ type: 'text', text: JSON.stringify([{ title: 'Batman #493' }, { title: 'batman #0493' }]) }],
    stop_reason: 'end_turn',
  });
  query.mockResolvedValue({ rows: [] });

  const res = await request(app).get('/api/search/search-missing/user-1').query({ q: 'Knightfall saga' });

  expect(res.body.results).toHaveLength(1);
});

it('a reply with no list is an error, not "no comics found"', async () => {
  create.mockResolvedValue({
    content: [{ type: 'thinking', thinking: '…', signature: 'x' }],
    stop_reason: 'max_tokens',
    usage: { input_tokens: 850, output_tokens: 8000 },
  });

  const res = await request(app).get('/api/search/search-all').query({ q: 'Knightfall saga' });

  expect(res.status).toBe(500);
  // Recorded as unusable, with what it still cost
  expect(recordSearchCall).toHaveBeenCalledWith(expect.objectContaining({
    cached: false, outcome: 'invalid', inputTokens: 850, outputTokens: 8000, resultCount: 0,
  }));
});

it('records an answer from Claude with its tokens and time, and a saved list as cached', async () => {
  create.mockResolvedValue(thinkingFirst);

  await request(app).get('/api/search/search-all').query({ q: 'Knightfall saga' });

  expect(recordSearchCall).toHaveBeenCalledWith(expect.objectContaining({
    query: 'Knightfall saga', model: 'claude-haiku-5-5', promptVersion: 2,
    cached: false, inputTokens: 850, outputTokens: 2400, resultCount: 2, outcome: 'ok',
  }));
  expect(recordSearchCall.mock.calls[0][0].durationMs).toEqual(expect.any(Number));

  readSearchResults.mockResolvedValue(JSON.parse(saveSearchResults.mock.calls[0][1]));
  await request(app).get('/api/search/search-all').query({ q: 'Knightfall saga' });

  expect(recordSearchCall).toHaveBeenLastCalledWith(expect.objectContaining({
    cached: true, inputTokens: null, outputTokens: null, resultCount: 2, outcome: 'ok',
  }));
});

it('records an empty answer and a failed request apart from a good one', async () => {
  create.mockResolvedValueOnce({ content: [{ type: 'text', text: '[]' }], stop_reason: 'end_turn', usage: { input_tokens: 850, output_tokens: 5 } });
  await request(app).get('/api/search/search-all').query({ q: 'no such comic' });
  expect(recordSearchCall).toHaveBeenLastCalledWith(expect.objectContaining({ outcome: 'empty', resultCount: 0 }));

  create.mockRejectedValueOnce(new Error('overloaded'));
  const res = await request(app).get('/api/search/search-all').query({ q: 'Knightfall saga' });
  expect(res.status).toBe(500);
  expect(recordSearchCall).toHaveBeenLastCalledWith(expect.objectContaining({ outcome: 'error', inputTokens: null }));
});
it('All Comics marks the comics already in the collection', async () => {
  create.mockResolvedValue(thinkingFirst);
  query.mockResolvedValue({ rows: [ownedComic('c-497', 'Batman', '497')] });

  const res = await request(app).get('/api/search/search-all').query({ q: 'Knightfall saga' });

  expect(res.body.results.map((r: Result) => [r.title, r.already_owned])).toEqual([
    ['Batman #492', false],
    ['Batman #497', true],
  ]);
});

it('puts each comic in a group, counting anything unexpected as Related', async () => {
  create.mockResolvedValue({
    content: [{ type: 'text', text: JSON.stringify([
      { title: 'Batman #492', group: 'Main story' },
      { title: 'Detective Comics #659', group: 'tie-in' },
      { title: 'Vengeance of Bane #1', group: 'Prelude' },
      { title: 'Robin #1' },
    ]) }],
    stop_reason: 'end_turn',
  });

  const res = await request(app).get('/api/search/search-all').query({ q: 'Knightfall saga' });

  expect(res.body.results.map((r: Result) => r.group)).toEqual(['Main story', 'Tie-in', 'Related', 'Related']);
});

it('My Collection gives each match its cover and where it lives in the collection', async () => {
  query
    .mockResolvedValueOnce({ rows: [{ comic_id: 'c-497', title: 'Batman #497', description: 'Bane breaks Batman.', similarity: '0.46' }] })
    .mockResolvedValueOnce({ rows: [ownedComic('c-497', 'Batman', '497', 'https://covers.example/497.jpg')] });

  const res = await request(app).get('/api/search/search/user-1').query({ q: 'Knightfall saga' });

  expect(res.status).toBe(200);
  expect(res.body.results[0]).toMatchObject({
    comic_id: 'c-497',
    cover: 'https://covers.example/497.jpg',
    publisher_id: 'pub-dc',
    publisher_name: 'DC',
    title_id: 'title-batman',
    series: 'Batman',
  });
});
it('Find Missing counts the owned issues by group instead of hiding them silently', async () => {
  create.mockResolvedValue({
    content: [
      {
        type: 'text',
        text: JSON.stringify([
          { title: 'Batman #497', description: 'x', publisher: 'DC Comics', year: '1993', group: 'Main story' },
          { title: 'Batman #498', description: 'x', publisher: 'DC Comics', year: '1993', group: 'Main story' },
          { title: 'Robin #1', description: 'x', publisher: 'DC Comics', year: '1993', group: 'Tie-in' },
        ]),
      },
    ],
  });
  query.mockResolvedValue({ rows: [{ cbTitle: 'Batman', comicIssue: '497' }, { cbTitle: 'Batman', comicIssue: '498' }] });

  const res = await request(app).get('/api/search/search-missing/user-1').query({ q: 'Knightfall saga' });

  expect(res.body.results.map((r: Result) => r.title)).toEqual(['Robin #1']);
  expect(res.body.owned_counts).toEqual({ 'Main story': 2 });
});

// ---------------------------------------------------------------------------
// Streamed searches: each comic as Claude writes it

/** A Claude stream that writes `text` in pieces of `size` characters */
const claudeStream = (text: string, size = 15, stopReason = 'end_turn', outputTokens = 2400) => {
  const pieces: string[] = [];
  for (let at = 0; at < text.length; at += size) pieces.push(text.slice(at, at + size));
  return {
    async *[Symbol.asyncIterator]() {
      yield { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } };
      for (const piece of pieces) yield { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: piece } };
    },
    finalMessage: async () => ({ stop_reason: stopReason, usage: { input_tokens: 850, output_tokens: outputTokens } }),
  };
};

interface StreamLine {
  type: string;
  comic?: Result;
  owned_counts?: Record<string, number>;
  error?: string;
}

/** The lines a streamed search sent, in order */
const streamedLines = async (path: string, q: string): Promise<StreamLine[]> => {
  const res = await request(app).get(path).query({ q }).buffer(true)
    .parse((response, callback) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => { body += chunk; });
      response.on('end', () => callback(null, body));
    });
  expect(res.status).toBe(200);
  expect(res.headers['content-type']).toContain('application/x-ndjson');
  return String(res.body).trim().split('\n').map(line => JSON.parse(line));
};

const knightfall = JSON.stringify([
  { title: 'Batman #491', description: 'Knightfall begins.', publisher: 'DC Comics', year: '1993', group: 'Main story' },
  { title: 'Batman #0491', description: 'The same issue again.', publisher: 'DC Comics', year: '1993', group: 'Main story' },
  { title: 'Batman #497', description: 'Bane breaks Batman.', publisher: 'DC Comics', year: '1993', group: 'Main story' },
  { title: 'Shadow of the Bat #16', description: 'A tie-in.', publisher: 'DC Comics', year: '1993', group: 'tie-in' },
]);

describe('streamed All Comics', () => {
  it('starts at once, sends each comic once as it arrives, then says it is done', async () => {
    stream.mockReturnValue(claudeStream(knightfall));
    query.mockResolvedValue({ rows: [ownedComic('c1', 'Batman', '497')] });

    const lines = await streamedLines('/api/search/search-all/stream', 'Knightfall');

    expect(lines[0]).toEqual({ type: 'start' });
    expect(lines[lines.length - 1]).toEqual({ type: 'done' });
    expect(lines.filter(l => l.type === 'comic').map(l => [l.comic?.title, l.comic?.group, l.comic?.already_owned])).toEqual([
      ['Batman #491', 'Main story', false],
      ['Batman #497', 'Main story', true],
      ['Shadow of the Bat #16', 'Tie-in', false],
    ]);
    expect(create).not.toHaveBeenCalled();
  });

  it('saves the whole list once, records the answer, and sends a saved list next time without asking Claude', async () => {
    stream.mockReturnValue(claudeStream(knightfall));
    await streamedLines('/api/search/search-all/stream', 'Knightfall');

    expect(saveSearchResults).toHaveBeenCalledTimes(1);
    expect(JSON.parse(saveSearchResults.mock.calls[0][1])).toHaveLength(3);
    expect(recordSearchCall).toHaveBeenCalledWith(expect.objectContaining({
      cached: false, outcome: 'ok', resultCount: 3, inputTokens: 850, outputTokens: 2400,
    }));

    readSearchResults.mockResolvedValue(JSON.parse(saveSearchResults.mock.calls[0][1]));
    stream.mockReset();
    const again = await streamedLines('/api/search/search-all/stream', 'Knightfall');

    expect(stream).not.toHaveBeenCalled();
    expect(again.filter(l => l.type === 'comic')).toHaveLength(3);
    expect(recordSearchCall).toHaveBeenLastCalledWith(expect.objectContaining({ cached: true }));
  });

  it('keeps the comics that arrived when Claude runs out of room, and records it as partial', async () => {
    const cutOff = knightfall.slice(0, knightfall.indexOf('Shadow of the Bat') - 5);
    stream.mockReturnValue(claudeStream(cutOff, 15, 'max_tokens', 8000));
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    const lines = await streamedLines('/api/search/search-all/stream', 'Spider-Man');

    expect(lines.filter(l => l.type === 'comic')).toHaveLength(2);
    expect(lines[lines.length - 1]).toEqual({ type: 'done' });
    expect(recordSearchCall).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'partial', resultCount: 2, outputTokens: 8000 }));
    expect(saveSearchResults).toHaveBeenCalledTimes(1);
  });

  it('ends with an error line when the reply has no list, and records it as unusable', async () => {
    stream.mockReturnValue(claudeStream('Sorry, I cannot help with that.'));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const lines = await streamedLines('/api/search/search-all/stream', 'xyz');

    expect(lines[lines.length - 1]).toMatchObject({ type: 'error' });
    expect(recordSearchCall).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'invalid', resultCount: 0 }));
    expect(saveSearchResults).not.toHaveBeenCalled();
  });

  it('ends with an error line when the request to Claude fails', async () => {
    stream.mockImplementation(() => { throw new Error('overloaded'); });
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const lines = await streamedLines('/api/search/search-all/stream', 'Knightfall');

    expect(lines.map(l => l.type)).toEqual(['start', 'error']);
    expect(recordSearchCall).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'error' }));
  });
});

describe('streamed Find Missing', () => {
  it('sends only the comics not owned, and counts the owned ones by group at the end', async () => {
    stream.mockReturnValue(claudeStream(knightfall));
    query.mockResolvedValue({ rows: [ownedComic('c1', 'Batman', '497')] });

    const lines = await streamedLines('/api/search/search-missing/user-1/stream', 'Knightfall');

    expect(lines.filter(l => l.type === 'comic').map(l => l.comic?.title)).toEqual(['Batman #491', 'Shadow of the Bat #16']);
    expect(lines[lines.length - 1]).toEqual({ type: 'done', owned_counts: { 'Main story': 1 } });
  });
});

it('All Comics shows an issue Claude lists twice only once', async () => {
  create.mockResolvedValue({ content: [{ type: 'text', text: knightfall }], stop_reason: 'end_turn' });

  const res = await request(app).get('/api/search/search-all').query({ q: 'Knightfall' });

  expect(res.body.results.map((r: Result) => r.title)).toEqual(['Batman #491', 'Batman #497', 'Shadow of the Bat #16']);
});