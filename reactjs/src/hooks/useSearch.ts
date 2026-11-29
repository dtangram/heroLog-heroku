import { useState, useCallback, useEffect, useRef } from 'react';
import axios from 'axios';
import { z } from 'zod';
import { JsonValue, jsonValueSchema } from '../types/json';
import { API_URL, sessionHeaders } from '../API';
import { SEARCH_CACHE_MS, SLOW_SEARCH_MS } from '../constants/search';

export interface CollectionResult {
  comic_id: string;
  title: string;
  description: string;
  similarity_score: number;
  /** The comic's cover, if it has one */
  cover?: string | null;
  /** Where the comic lives in the collection, for linking to it */
  publisher_id?: string | null;
  publisher_name?: string | null;
  title_id?: string | null;
  series?: string | null;
}

/** How All Comics and Find Missing results are grouped */
export type ResultGroup = 'Main story' | 'Tie-in' | 'Related';

export interface ClaudeResult {
  title: string;
  description: string;
  publisher: string;
  year: string;
  already_owned?: boolean;
  group?: ResultGroup;
  source: string;
}

export type SearchMode = 'collection' | 'all' | 'missing';

/** Find Missing: how many issues of each group the collector already owns */
export type OwnedCounts = Partial<Record<ResultGroup, number>>;

interface CachedSearch {
  at: number;
  collectionResults: CollectionResult[];
  claudeResults: ClaudeResult[];
  ownedCounts: OwnedCounts;
}

/** Text the service may leave out; shown as blank, as before */
const text = z.string().nullish().transform(value => value ?? '');

const collectionResultSchema = z.object({
  comic_id: z.union([z.string(), z.number()]).transform(String),
  title: text,
  description: text,
  similarity_score: z.number(),
  cover: z.string().nullish(),
  publisher_id: z.string().nullish(),
  publisher_name: z.string().nullish(),
  title_id: z.string().nullish(),
  series: z.string().nullish(),
});

/** Anything other than Main story or Tie-in counts as Related */
const resultGroupSchema = z
  .string()
  .optional()
  .transform((group): ResultGroup | undefined =>
    group === undefined ? undefined : group === 'Main story' || group === 'Tie-in' ? group : 'Related'
  );

const claudeResultSchema = z.object({
  title: text,
  description: text,
  publisher: text,
  // Claude sometimes gives the year as a number
  year: z.union([z.string(), z.number()]).nullish().transform(year => (year === null || year === undefined ? '' : String(year))),
  already_owned: z.boolean().optional(),
  group: resultGroupSchema,
  source: text,
});

/** A search reply; the results are checked one by one below */
const searchReplySchema = z.object({
  status: z.string(),
  results: z.array(jsonValueSchema).optional(),
  owned_counts: z
    .object({ 'Main story': z.number().optional(), 'Tie-in': z.number().optional(), Related: z.number().optional() })
    .optional(),
});

/** My Collection results; any that don't look like one are left out */
const readCollectionResults = (items: JsonValue[]): CollectionResult[] =>
  items.flatMap(item => {
    const result = collectionResultSchema.safeParse(item);
    return result.success ? [result.data] : [];
  });

/** All Comics and Find Missing results; any that don't look like one are left out */
const readClaudeResults = (items: JsonValue[]): ClaudeResult[] =>
  items.flatMap(item => {
    const result = claudeResultSchema.safeParse(item);
    return result.success ? [result.data] : [];
  });

const cacheKey = (mode: SearchMode, query: string) => `${mode}|${query.trim().toLowerCase()}`;


export const useSearch = (userId: string | undefined) => {
  const [query, setQuery] = useState<string>('');
  const [mode, setMode] = useState<SearchMode>('collection');
  const [collectionResults, setCollectionResults] = useState<CollectionResult[]>([]);
  const [claudeResults, setClaudeResults] = useState<ClaudeResult[]>([]);
  const [ownedCounts, setOwnedCounts] = useState<OwnedCounts>({});
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSlow, setIsSlow] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  // What was actually searched, so the results heading doesn't change as the user types
  const [searchedQuery, setSearchedQuery] = useState<string>('');
  const [searchedMode, setSearchedMode] = useState<SearchMode>('collection');

  // Lets a new search cancel one that's still running
  const abortRef = useRef<AbortController | null>(null);
  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Each tab's results for each search, so switching back is instant
  const cacheRef = useRef(new Map<string, CachedSearch>());

  const clearSlowTimer = () => {
    if (slowTimerRef.current) {
      clearTimeout(slowTimerRef.current);
      slowTimerRef.current = null;
    }
  };

  // Cancel any running search if the user leaves the page
  useEffect(() => () => {
    abortRef.current?.abort();
    clearSlowTimer();
  }, []);

  const handleSearch = useCallback(async (searchMode: SearchMode = mode, searchQuery: string = query): Promise<void> => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;

    abortRef.current?.abort();

    // Same tab, same search, a few minutes ago: show those results again straight away
    const key = cacheKey(searchMode, trimmed);
    const cached = cacheRef.current.get(key);
    if (cached && Date.now() - cached.at < SEARCH_CACHE_MS) {
      clearSlowTimer();
      setIsSlow(false);
      setIsLoading(false);
      setError('');
      setHasSearched(true);
      setSearchedQuery(trimmed);
      setSearchedMode(searchMode);
      setCollectionResults(cached.collectionResults);
      setClaudeResults(cached.claudeResults);
      setOwnedCounts(cached.ownedCounts);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    clearSlowTimer();
    setIsSlow(false);
    slowTimerRef.current = setTimeout(() => setIsSlow(true), SLOW_SEARCH_MS);

    setIsLoading(true);
    setError('');
    setHasSearched(true);
    setSearchedQuery(trimmed);
    setSearchedMode(searchMode);
    setCollectionResults([]);
    setClaudeResults([]);
    setOwnedCounts({});

    try {
      const params = { q: trimmed };
      // Searches need a session (signed in or guest); a collection is searchable only by its owner
      const config = { params, signal: controller.signal, headers: await sessionHeaders() };

      const url =
        searchMode === 'collection' ? `${API_URL}/search/search/${userId}`
        : searchMode === 'all' ? `${API_URL}/search/search-all`
        : `${API_URL}/search/search-missing/${userId}`;

      const response = await axios.get(url, config);

      // A newer search started while this one was running: ignore its answer
      if (controller.signal.aborted) return;

      const reply = searchReplySchema.safeParse(response.data);
      if (reply.success && reply.data.status === 'Success') {
        const results = reply.data.results ?? [];
        const entry: CachedSearch = {
          at: Date.now(),
          collectionResults: searchMode === 'collection' ? readCollectionResults(results) : [],
          claudeResults: searchMode === 'collection' ? [] : readClaudeResults(results),
          ownedCounts: reply.data.owned_counts ?? {},
        };
        cacheRef.current.set(key, entry);
        setCollectionResults(entry.collectionResults);
        setClaudeResults(entry.claudeResults);
        setOwnedCounts(entry.ownedCounts);
      }
    } catch (err) {
      // A newer search replaced this one; leave the state to it
      if (axios.isCancel(err) || controller.signal.aborted) return;
      console.error('❌ Search error:', err);
      // 503: the AI service behind collection search is out of credits or busy
      setError(
        axios.isAxiosError(err) && err.response?.status === 503
          ? 'Searching your collection is unavailable right now. All Comics and Find Missing still work.'
          : 'Failed to connect to search service. Please try again.'
      );
    } finally {
      if (abortRef.current === controller) {
        clearSlowTimer();
        setIsSlow(false);
        setIsLoading(false);
      }
    }
  }, [query, mode, userId]);

  /**
   * Switch tabs. After a search, the new tab searches for the same thing
   * (instantly if it already has results for it).
   */
  const changeMode = useCallback((next: SearchMode): void => {
    setMode(next);
    // What's in the search box now, in case it was changed since the last search
    const text = query.trim() || searchedQuery;
    if (hasSearched && text && next !== searchedMode) {
      handleSearch(next, text);
    }
  }, [query, hasSearched, searchedQuery, searchedMode, handleSearch]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') handleSearch();
  }, [handleSearch]);

  const handleSuggestionClick = useCallback((suggestion: string): void => {
    setQuery(suggestion);
  }, []);

  const clearError = useCallback((): void => {
    setError('');
  }, []);

  const hasResults = collectionResults.length > 0 || claudeResults.length > 0;

  return {
    query,
    setQuery,
    mode,
    setMode,
    changeMode,
    collectionResults,
    claudeResults,
    ownedCounts,
    isLoading,
    isSlow,
    error,
    hasSearched,
    hasResults,
    searchedQuery,
    searchedMode,
    handleSearch,
    handleKeyDown,
    handleSuggestionClick,
    clearError
  };
};