/// <reference types="jest" />
import { createComicListParser } from '../comicListStream';

const list = JSON.stringify([
  { title: 'Batman #491', description: 'Knightfall begins: {braces} and "quotes" in text.', group: 'Main story' },
  { title: 'Batman #492', description: 'A \\ backslash.', group: 'Main story' },
  { title: 'Shadow of the Bat #16', group: 'Tie-in' },
]);

/** Feeds text in pieces of `size` characters and collects every object completed */
const feedInPieces = (text: string, size: number) => {
  const parser = createComicListParser();
  const found = [];
  for (let at = 0; at < text.length; at += size) found.push(...parser.feed(text.slice(at, at + size)));
  return { parser, found };
};

it('returns each comic as soon as its object closes, however the text is split', () => {
  for (const size of [1, 3, 7, 50, list.length]) {
    const { parser, found } = feedInPieces(list, size);
    expect(found.map(comic => (comic as { title: string }).title)).toEqual(['Batman #491', 'Batman #492', 'Shadow of the Bat #16']);
    expect(parser.finished).toBe(true);
  }
});

it('does not return an object before it is complete', () => {
  const parser = createComicListParser();
  expect(parser.feed('[{"title": "Batman #491", "description": "Bane')).toEqual([]);
  expect(parser.feed(' arrives"}, {"title"')).toEqual([{ title: 'Batman #491', description: 'Bane arrives' }]);
});

it('skips a sentence or code fence before the list', () => {
  const { found } = feedInPieces(`Here you go:\n\`\`\`json\n${list}\n\`\`\``, 5);
  expect(found).toHaveLength(3);
});

it('keeps the comics before a cut-off, and says the list never finished', () => {
  const { parser, found } = feedInPieces(list.slice(0, list.indexOf('Shadow of the Bat') + 5), 4);
  expect(found).toHaveLength(2);
  expect(parser.started).toBe(true);
  expect(parser.finished).toBe(false);
});

it('notices when there is no list at all', () => {
  const parser = createComicListParser();
  parser.feed('I could not find any comics for that search.');
  expect(parser.started).toBe(false);
});