import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import axios from 'axios';
import { makeStore } from '../../store';
import API, { sessionHeaders } from '../../API';
import Search from './Search';
import { SLOW_SEARCH_MS } from '../../constants/search';

jest.mock('axios');
// The wish list store talks to the site API, not the search service
jest.mock('../../API', () => ({
  __esModule: true,
  default: { get: jest.fn(() => new Promise(() => {})), post: jest.fn() },
  API_URL: 'https://herolog.example/api',
  // Search sends the session token with each request
  sessionHeaders: jest.fn(async () => ({ Authorization: 'Bearer test-token' })),
}));
const mockedAxios = axios as jest.Mocked<typeof axios>;

/** A request we resolve by hand, to look at the page while a search is running. */
/** What the mocked axios.get resolves to: a reply body under data */
interface SearchResponse {
  data: object;
}

const deferred = () => {
  let resolve!: (value: SearchResponse) => void;
  const promise = new Promise<SearchResponse>(r => { resolve = r; });
  return { promise, resolve };
};

const collectionResponse = (titles: string[]) => ({
  data: {
    status: 'Success',
    results: titles.map((title, i) => ({
      comic_id: `id-${i}`,
      title,
      description: 'A dark story.',
      similarity_score: 0.9,
    })),
  },
});

const renderSearch = () =>
  render(
    <Provider store={makeStore()}>
      <MemoryRouter initialEntries={['/search/user-1']}>
        <Routes>
          <Route path="/search/:userId" element={<Search />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );

const search = (text: string) => {
  fireEvent.change(screen.getByLabelText('Search comics'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
};

/** A streamed All Comics or Find Missing reply, released a few lines at a time by the test */
const streamReply = (status = 200) => {
  const encoder = new TextEncoder();
  const waiting: Array<(result: ReadableStreamReadResult<Uint8Array>) => void> = [];
  const ready: Array<ReadableStreamReadResult<Uint8Array>> = [];
  const push = (result: ReadableStreamReadResult<Uint8Array>) => {
    const reader = waiting.shift();
    if (reader) reader(result);
    else ready.push(result);
  };
  return {
    response: {
      ok: status >= 200 && status < 300,
      status,
      body: {
        getReader: () => ({
          read: () => new Promise<ReadableStreamReadResult<Uint8Array>>(resolve => {
            const next = ready.shift();
            if (next) resolve(next);
            else waiting.push(resolve);
          }),
        }),
      },
    },
    send: (...lines: object[]) =>
      push({ done: false, value: encoder.encode(lines.map(line => `${JSON.stringify(line)}\n`).join('')) }),
    end: () => push({ done: true, value: undefined }),
  };
};

const comicLine = (title: string, extra: object = {}) => ({
  type: 'comic',
  comic: { title, description: 'x', publisher: 'DC Comics', year: '1993', source: 'claude', group: 'Main story', ...extra },
});

/** A whole streamed reply at once */
const streamed = (lines: object[]) => {
  const reply = streamReply();
  reply.send({ type: 'start' }, ...lines);
  reply.end();
  return reply.response;
};

const mockedFetch = jest.fn();
beforeAll(() => { global.fetch = mockedFetch; });

describe('Search page while a search runs', () => {
  beforeAll(() => {
    window.scrollTo = jest.fn();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(axios.isCancel).mockReturnValue(false);
  });

  it('keeps the form visible and shows skeleton cards where results will appear', async () => {
    const request = deferred();
    mockedAxios.get.mockReturnValue(request.promise);
    renderSearch();

    search('dark 90s Batman');

    // Form is still there and usable
    expect(screen.getByLabelText('Search comics')).toHaveValue('dark 90s Batman');
    expect(screen.getByRole('button', { name: 'My Collection' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Searching' })).toBeDisabled();

    // Status line and 5 placeholder cards (collection search returns 5)
    expect(screen.getByRole('status')).toHaveTextContent('Searching the Multiverse for "dark 90s Batman"');
    expect(screen.queryAllByTestId('result-skeleton')).toHaveLength(5);

    await act(async () => request.resolve(collectionResponse(['Batman #497', 'Batman #500'])));

    expect(screen.queryAllByTestId('result-skeleton')).toHaveLength(0);
    expect(screen.getByText('Batman #497')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Search' })).toBeEnabled();
  });

  it('keeps the results heading on the searched words while the user types', async () => {
    mockedAxios.get.mockResolvedValue(collectionResponse(['Batman #497']));
    renderSearch();

    search('Knightfall saga');
    expect(await screen.findByText('Batman #497')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search comics'), { target: { value: '' } });

    expect(screen.getByRole('heading', { name: 'Results for "Knightfall saga"' })).toBeInTheDocument();
    expect(screen.queryByText('Results for ""')).not.toBeInTheDocument();
  });

  it('explains a slow Claude search after 8 seconds', () => {
    jest.useFakeTimers();
    try {
      mockedFetch.mockReturnValue(new Promise(() => {}));
      renderSearch();

      fireEvent.click(screen.getByRole('button', { name: 'All Comics' }));
      search('Knightfall saga');
      expect(screen.queryAllByTestId('result-skeleton')).toHaveLength(6);

      act(() => {
        jest.advanceTimersByTime(SLOW_SEARCH_MS);
      });

      expect(screen.getByRole('status')).toHaveTextContent('as soon as they are found');
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows only the newest search when an older one finishes late', async () => {
    const first = deferred();
    const second = deferred();
    mockedAxios.get.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    renderSearch();

    search('Superman');
    fireEvent.change(screen.getByLabelText('Search comics'), { target: { value: 'Batman' } });
    fireEvent.keyDown(screen.getByLabelText('Search comics'), { key: 'Enter' });

    await act(async () => second.resolve(collectionResponse(['Batman #500'])));
    await act(async () => first.resolve(collectionResponse(['Superman #75'])));

    expect(screen.getByText('Batman #500')).toBeInTheDocument();
    expect(screen.queryByText('Superman #75')).not.toBeInTheDocument();
    const firstSignal = mockedAxios.get.mock.calls[0][1]?.signal;
    expect(firstSignal?.aborted).toBe(true);
  });
});

describe('Switching tabs', () => {
  beforeAll(() => {
    window.scrollTo = jest.fn();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(axios.isCancel).mockReturnValue(false);
  });

  it('searches the new tab for the same words, and remembers each tab\'s results', async () => {
    mockedAxios.get.mockResolvedValue(collectionResponse(['Batman #497']));
    mockedFetch.mockImplementation(async () => streamed([comicLine('Robin #1'), { type: 'done' }]));
    renderSearch();

    search('Knightfall saga');
    expect(await screen.findByText('Batman #497')).toBeInTheDocument();

    // All Comics runs on its own, without pressing Search again
    fireEvent.click(screen.getByRole('button', { name: 'All Comics' }));
    expect(await screen.findByText('Robin #1')).toBeInTheDocument();
    expect(mockedFetch.mock.calls[0][0]).toContain('/search/search-all/stream?q=Knightfall+saga');

    // Back to My Collection, then All Comics again: both shown from memory, no new requests
    fireEvent.click(screen.getByRole('button', { name: 'My Collection' }));
    expect(await screen.findByText('Batman #497')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'All Comics' }));
    expect(await screen.findByText('Robin #1')).toBeInTheDocument();
    expect(mockedAxios.get).toHaveBeenCalledTimes(1);
    expect(mockedFetch).toHaveBeenCalledTimes(1);
  });
});

describe('Search results and the Wish List', () => {
  beforeAll(() => {
    window.scrollTo = jest.fn();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(axios.isCancel).mockReturnValue(false);
    localStorage.setItem('id', '11111111-2222-4333-8444-555555555555');
    localStorage.setItem('token', 'test-token');
    // Signed in, so the page loads the wish list: an empty one
    (API.get as jest.Mock).mockResolvedValue({ success: true, data: [] });
  });

  afterEach(() => localStorage.clear());

  it('offers "Add to Wish List" on comics you don\'t own, not on ones you do', async () => {
    mockedFetch.mockImplementation(async () => streamed([
      comicLine('Detective Comics #27', { already_owned: false }),
      comicLine('Batman #497', { already_owned: true }),
      { type: 'done', owned_counts: {} },
    ]));
    renderSearch();

    fireEvent.click(screen.getByRole('button', { name: 'Find Missing' }));
    await act(async () => search('Batman'));

    expect(screen.getByRole('button', { name: 'Add to Wish List: Detective Comics #27' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add batman #497/i })).not.toBeInTheDocument();
  });
});

describe('Collection search when the AI service is unavailable', () => {
  beforeAll(() => {
    window.scrollTo = jest.fn();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(axios.isCancel).mockReturnValue(false);
    jest.mocked(axios.isAxiosError).mockReturnValue(true);
    // resetAllMocks also clears the global uuid mock, so give Search an ID directly
    localStorage.setItem('id', '11111111-2222-4333-8444-555555555555');
  });

  afterEach(() => localStorage.clear());

  it('explains that only collection search is down, instead of a connection error', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockedAxios.get.mockRejectedValue({ response: { status: 503 } });
    renderSearch();

    await act(async () => search('Batman'));

    expect(screen.getByText(/searching your collection is unavailable right now/i)).toBeInTheDocument();
    expect(screen.queryByText(/failed to connect/i)).not.toBeInTheDocument();
  });

  it('says All Comics took too long when Heroku cuts it off, not that the collection is down', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockedFetch.mockResolvedValue(streamReply(503).response);
    renderSearch();

    fireEvent.click(screen.getByRole('button', { name: 'All Comics' }));
    await act(async () => search('milestone collector issues'));

    expect(screen.getByText(/this search took too long to finish/i)).toBeInTheDocument();
    expect(screen.queryByText(/searching your collection is unavailable/i)).not.toBeInTheDocument();
  });

  it('shows how many comics are still being prepared for My Collection search', async () => {
    mockedAxios.post.mockResolvedValue({ data: { status: 'Success', job_id: 4, total_comics: 12 } });
    mockedAxios.get.mockResolvedValue({
      data: { status: 'Success', job: { id: 4, total_comics: 12, processed_comics: 5, percentage: 42, status: 'running' } },
    });
    renderSearch();

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Getting 12 comics ready for search (5 of 12 done)')
    );
  });
});

describe('All Comics and Find Missing arrive as Claude writes them', () => {
  beforeAll(() => {
    window.scrollTo = jest.fn();
  });

  beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(axios.isCancel).mockReturnValue(false);
    jest.mocked(axios.isAxiosError).mockReturnValue(false);
    jest.mocked(sessionHeaders).mockResolvedValue({ Authorization: 'Bearer test-token' });
  });

  it('shows the first comics while the rest are still coming, then finishes', async () => {
    const reply = streamReply();
    mockedFetch.mockResolvedValue(reply.response);
    renderSearch();

    fireEvent.click(screen.getByRole('button', { name: 'All Comics' }));
    await act(async () => search('Knightfall'));
    expect(screen.queryAllByTestId('result-skeleton')).toHaveLength(6);

    await act(async () => reply.send({ type: 'start' }, comicLine('Batman #491'), comicLine('Batman #492')));

    expect(await screen.findByText('Batman #491')).toBeInTheDocument();
    expect(screen.getByText('Batman #492')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Finding more comics…');
    expect(screen.queryAllByTestId('result-skeleton')).toHaveLength(2);

    await act(async () => reply.send({ type: 'waiting' }, comicLine('Batman #497'), { type: 'done' }));

    expect(await screen.findByText('Batman #497')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Finding more comics…')).not.toBeInTheDocument());
    expect(screen.queryAllByTestId('result-skeleton')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Search' })).toBeEnabled();
  });

  it('keeps the comics found so far when the search stops partway, and says so', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const reply = streamReply();
    mockedFetch.mockResolvedValue(reply.response);
    renderSearch();

    fireEvent.click(screen.getByRole('button', { name: 'All Comics' }));
    await act(async () => search('Spider-Man'));
    await act(async () => {
      reply.send({ type: 'start' }, comicLine('Amazing Fantasy #15'), { type: 'error', error: 'The search could not be finished.' });
    });

    expect(await screen.findByText('The search stopped before it finished. These are the comics found so far.')).toBeInTheDocument();
    expect(screen.getByText('Amazing Fantasy #15')).toBeInTheDocument();
  });

  it('Find Missing says how many of each group are owned once the list is done', async () => {
    mockedFetch.mockImplementation(async () => streamed([
      comicLine('Batman #491'),
      { type: 'done', owned_counts: { 'Main story': 2 } },
    ]));
    renderSearch();

    fireEvent.click(screen.getByRole('button', { name: 'Find Missing' }));
    await act(async () => search('Knightfall'));

    expect(await screen.findByText('Batman #491')).toBeInTheDocument();
    expect(mockedFetch.mock.calls[0][0]).toContain('/search/search-missing/');
    expect(mockedFetch.mock.calls[0][1].headers).toEqual({ Authorization: 'Bearer test-token' });
    expect(await screen.findByText(/1 missing · you own 2/)).toBeInTheDocument();
  });
});