/// <reference types="jest" />
import fs from 'fs';
import path from 'path';
import {
  compareSummaries, evalCasesSchema, scoreCase, scoreRun, stability, summarize,
} from '../searchEval';
import type { EvalCase, RunOutcome } from '../searchEval';

const knightfall: EvalCase = {
  id: 'knightfall',
  query: 'Knightfall',
  storyline: true,
  mustInclude: [
    { title: 'Batman #491', group: 'Main story' },
    { title: 'Detective Comics #659', group: 'Main story' },
    { title: 'Batman #497' },
  ],
  mustExclude: ['Batman #999'],
};

const answer = [
  { title: 'Batman #0491', group: 'Main story' },
  { title: 'Detective Comics #659', group: 'Tie-in' },
  { title: 'Shadow of the Bat #16', group: 'main story' },
  { title: 'Batman #491', group: 'Main story' },
];

describe('scoreRun', () => {
  it('finds expected issues however the title is written, and spots wrong groups and duplicates', () => {
    const score = scoreRun(knightfall, answer);

    expect(score.recall).toBeCloseTo(2 / 3);
    expect(score.missing).toEqual(['Batman #497']);
    expect(score.groupAccuracy).toBe(0.5);
    expect(score.wrongGroups).toEqual([{ title: 'Detective Comics #659', expected: 'Main story', got: 'Tie-in' }]);
    expect(score.duplicates).toEqual(['Batman #491']);
    expect(score.forbiddenFound).toEqual([]);
  });

  it('counts must-not-appear issues', () => {
    expect(scoreRun(knightfall, [{ title: 'Batman #999' }]).forbiddenFound).toEqual(['Batman #999']);
  });

  it('flags grouped comics when the search is not a storyline, and has no recall to report', () => {
    const character: EvalCase = { id: 'spidey', query: 'Spider-Man', storyline: false, mustInclude: [], mustExclude: [] };
    const score = scoreRun(character, [
      { title: 'Amazing Spider-Man #1', group: 'Related' },
      { title: 'Amazing Spider-Man #300', group: 'Main story' },
    ]);

    expect(score.nonStorylineGrouped).toEqual(['Amazing Spider-Man #300']);
    expect(score.recall).toBeNull();
    expect(score.groupAccuracy).toBeNull();
  });
});

describe('stability', () => {
  it('measures how alike the lists are and whether shared comics keep their group', () => {
    const result = stability([
      [{ title: 'Batman #491', group: 'Main story' }, { title: 'Batman #492', group: 'Main story' }],
      [{ title: 'Batman #491', group: 'Main story' }, { title: 'Batman #492', group: 'Tie-in' }, { title: 'Batman #493' }],
    ]);

    expect(result.listOverlap).toBeCloseTo(2 / 3);
    expect(result.groupAgreement).toBe(0.5);
  });

  it('has nothing to compare with a single run', () => {
    expect(stability([[{ title: 'Batman #491' }]])).toEqual({ listOverlap: null, groupAgreement: null });
  });
});

describe('scoreCase and summarize', () => {
  const outcomes: RunOutcome[] = [
    { comics: answer, failure: null, inputTokens: 900, outputTokens: 2000 },
    { comics: null, failure: 'format', inputTokens: 900, outputTokens: 40 },
    { comics: null, failure: 'error', inputTokens: null, outputTokens: null },
  ];

  it('scores the runs that answered and counts the ones that did not', () => {
    const result = scoreCase(knightfall, outcomes);

    expect(result.runs).toBe(3);
    expect(result.formatFailures).toBe(1);
    expect(result.errors).toBe(1);
    expect(result.recall).toBeCloseTo(2 / 3);
    expect(result.inputTokens).toBe(1800);
    expect(result.outputTokens).toBe(2040);
    expect(result.missing).toEqual(['Batman #497']);
  });

  it('summarizes the cases and reports what changed since the last run', () => {
    const before = summarize('claude-haiku-5-5', 2, 3, [scoreCase(knightfall, outcomes)]);
    const better: RunOutcome[] = [{ comics: [...answer, { title: 'Batman #497' }], failure: null, inputTokens: 900, outputTokens: 2100 }];
    const after = summarize('claude-haiku-5-5', 3, 1, [scoreCase(knightfall, better)]);

    expect(before.formatFailures).toBe(1);
    expect(compareSummaries(before, after)).toEqual(expect.arrayContaining([
      'recall: 67% → 100%',
      'unusable replies: 1 → 0',
      'failed requests: 1 → 0',
    ]));
    expect(compareSummaries(after, after)).toEqual([]);
  });
});

it('the test searches in evals/search/cases.json are all valid', () => {
  const file = path.resolve(__dirname, '..', '..', '..', 'evals', 'search', 'cases.json');
  const cases = evalCasesSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8')));
  const ids = cases.map(c => c.id);

  expect(new Set(ids).size).toBe(ids.length);
  expect(cases.some(c => !c.storyline)).toBe(true);
});