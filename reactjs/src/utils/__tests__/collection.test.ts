import { comicsOf, countLabel, issueRange, matchPublisherName, splitEmptyPublishers, splitEmptyTitles } from '../collection';

describe('countLabel', () => {
  it.each([
    [0, 'title', '0 titles'],
    [1, 'title', '1 title'],
    [4, 'title', '4 titles'],
    [1250, 'issue', '1,250 issues'],
    [undefined, 'issue', '0 issues'],
  ])('shows %p %s as %p', (count, word, expected) => {
    expect(countLabel(count as number | undefined, word)).toBe(expected);
  });
});

describe('issueRange', () => {
  it('shows the lowest and highest issue numbers', () => {
    expect(issueRange(401, 497)).toBe('#401–#497');
  });

  it('shows one number when there is only one', () => {
    expect(issueRange(27, 27)).toBe('#27');
  });

  it('shows nothing when no issue numbers are known', () => {
    expect(issueRange(null, null)).toBeNull();
  });
});
describe('comicsOf', () => {
  it('adds "Comics" to a title that does not end with it', () => {
    expect(comicsOf('Batman')).toBe('Batman Comics');
  });

  it('does not double it for titles that already end in Comic or Comics', () => {
    expect(comicsOf('Detective Comics')).toBe('Detective Comics');
    expect(comicsOf('Action Comics ')).toBe('Action Comics');
    expect(comicsOf('Marvel Comic')).toBe('Marvel Comic');
  });

  it('only checks the last word', () => {
    expect(comicsOf('Comics Greatest World')).toBe('Comics Greatest World Comics');
  });
});

describe('splitEmptyTitles', () => {
  const titles = [
    { id: 't1', cbTitle: 'Batman', collectpubId: 'p1', issueCount: 12 },
    { id: 't2', cbTitle: 'Aquaman', collectpubId: 'p1', issueCount: 0 },
  ];

  it('puts empty titles in their own list when others have issues', () => {
    expect(splitEmptyTitles(titles)).toEqual({ cards: [titles[0]], empty: [titles[1]] });
  });

  it('keeps everything as cards when nothing has issues yet', () => {
    expect(splitEmptyTitles([titles[1]])).toEqual({ cards: [titles[1]], empty: [] });
  });
});

describe('splitEmptyPublishers', () => {
  const publishers = [
    { id: 'p1', publisherName: 'DC Comics', collectpubUsersId: 'u1', titleCount: 3 },
    { id: 'p2', publisherName: 'Image', collectpubUsersId: 'u1', titleCount: 0 },
  ];

  it('puts publishers without titles in their own list', () => {
    expect(splitEmptyPublishers(publishers)).toEqual({ cards: [publishers[0]], empty: [publishers[1]] });
  });
});

describe('matchPublisherName', () => {
  const known = ['DC Comics', 'Marvel', 'Dark Horse Comics'];

  it("uses the collection's spelling for a publisher it already has", () => {
    expect(matchPublisherName('DC', known)).toBe('DC Comics');
    expect(matchPublisherName('marvel comics', known)).toBe('Marvel');
    expect(matchPublisherName(' dark horse ', known)).toBe('Dark Horse Comics');
  });

  it('keeps a new publisher as typed', () => {
    expect(matchPublisherName(' Image Comics ', known)).toBe('Image Comics');
  });
});