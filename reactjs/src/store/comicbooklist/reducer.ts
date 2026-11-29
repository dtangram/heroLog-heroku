import {
  REQ_COMIC_BOOK_TITLES_PENDING,
  REQ_COMIC_BOOK_TITLES_SUCCESS,
  REQ_COMIC_BOOK_TITLES_ERROR,
  REQ_COMIC_BOOK_TITLE_PENDING,
  REQ_COMIC_BOOK_TITLE_SUCCESS,
  REQ_COMIC_BOOK_TITLE_ERROR,
  ADD_COMIC_BOOK_TITLE_PENDING,
  ADD_COMIC_BOOK_TITLE_SUCCESS,
  ADD_COMIC_BOOK_TITLE_ERROR,
  UPDATE_COMIC_BOOK_TITLE_PENDING,
  UPDATE_COMIC_BOOK_TITLE_SUCCESS,
  UPDATE_COMIC_BOOK_TITLE_ERROR,
  DELETE_COMIC_BOOK_TITLE_PENDING,
  DELETE_COMIC_BOOK_TITLE_SUCCESS,
  DELETE_COMIC_BOOK_TITLE_ERROR,
} from '../actionTypes';

import { ComicBookTitle, parseTitle, parseTitles } from '../entities';
import { errorText } from '../helpers/errors';
import type { RequestStatus, StoreAction } from '../helpers/types';

interface ComicBookTitleState extends RequestStatus {
  data: ComicBookTitle;
}

interface ComicBookTitlesState extends RequestStatus {
  byId: Record<string, ComicBookTitleState>;
  allIds: string[];
}

/** Each publisher's titles, by publisher id */
export interface State {
  [collectpubId: string]: ComicBookTitlesState;
}

type Handler = (state: State, action: StoreAction) => State;

const initialPublisherState: ComicBookTitlesState = {
  byId: {},
  allIds: [],
  loadedAt: 0,
  isLoading: false,
  error: null,
};

const initialState: State = {};

const getPublisherState = (
  state: State,
  collectpubId: string
): ComicBookTitlesState => state[collectpubId] || initialPublisherState;

const findPublisherIdByTitleId = (state: State, id: string): string | null => {
  const publisherIds = Object.keys(state);
  
  for (const pubId of publisherIds) {
    const publisher = state[pubId];
    if (publisher?.byId?.[id]) {
      return pubId;
    }
  }
  
  return null;
};

const createTitleState = (
  data: ComicBookTitle,
  isLoading = false
): ComicBookTitleState => ({
  data,
  isLoading,
  loadedAt: Date.now(),
  error: null,
});

const updateTitleInState = (
  byId: Record<string, ComicBookTitleState>,
  id: string,
  updates: Partial<ComicBookTitleState>
): Record<string, ComicBookTitleState> => {
  const existingTitle = byId[id];
  
  if (!existingTitle) {
    return byId;
  }
  
  return {
    ...byId,
    [id]: {
      ...existingTitle,
      ...updates,
    },
  };
};

// Fetch all titles for a publisher - PENDING
const comicbooklistsPending = (state: State, action: StoreAction): State => {
  const { collectpubId = '' } = action.payload || {};
  
  if (!collectpubId) return state;
  
  const publisherState = getPublisherState(state, collectpubId);

  return {
    ...state,
    [collectpubId]: {
      ...publisherState,
      isLoading: true,
      error: null,
    },
  };
};

// Fetch all titles for a publisher - SUCCESS
const comicbooklistsSuccess = (state: State, action: StoreAction): State => {
  const { collectpubId = '' } = action.payload || {};
  
  if (!collectpubId) return state;
  
  const titles = parseTitles(action.data);
  const publisherState = getPublisherState(state, collectpubId);
  const now = Date.now();

  const newById = {
    ...publisherState.byId,
    ...Object.fromEntries(titles.map(title => [title.id, createTitleState(title)])),
  };

  const newAllIds = Array.from(new Set([
    ...publisherState.allIds,
    ...titles.map(title => title.id),
  ]));

  return {
    ...state,
    [collectpubId]: {
      byId: newById,
      allIds: newAllIds,
      loadedAt: now,
      isLoading: false,
      error: null,
    },
  };
};

// Fetch all titles for a publisher - ERROR
const comicbooklistsError = (state: State, action: StoreAction): State => {
  const { collectpubId = '' } = action.payload || {};
  
  if (!collectpubId) return state;
  
  const publisherState = getPublisherState(state, collectpubId);

  return {
    ...state,
    [collectpubId]: {
      ...publisherState,
      isLoading: false,
      error: errorText(action.err),
    },
  };
};

// Fetch/Create/Update single title - PENDING
const comicbooklistPending = (state: State, action: StoreAction): State => {
  const { id = '', comicbooklist } = action.payload || {};
  
  const collectpubId = comicbooklist?.collectpubId || findPublisherIdByTitleId(state, id);

  if (!collectpubId) return state;

  const publisherState = getPublisherState(state, collectpubId);
  const existingTitle = publisherState.byId[id];
  const titleData: ComicBookTitle = existingTitle?.data ?? {
    id,
    cbTitle: comicbooklist?.cbTitle ?? '',
    collectpubId,
  };

  return {
    ...state,
    [collectpubId]: {
      ...publisherState,
      byId: {
        ...publisherState.byId,
        [id]: {
          data: titleData,
          isLoading: true,
          loadedAt: existingTitle?.loadedAt || 0,
          error: null,
        },
      },
    },
  };
};

// Fetch/Create single title - SUCCESS
const comicbooklistSuccess = (state: State, action: StoreAction): State => {
  const title = parseTitle(action.data);
  
  if (!title || !title.collectpubId) return state;
  
  // ✅ FIX: Use the ID from the title data, not from payload
  const titleId = title.id;
  const { collectpubId } = title;
  
  const publisherState = getPublisherState(state, collectpubId);
  const existingData = publisherState.byId[titleId]?.data;

  const newAllIds = publisherState.allIds.includes(titleId)
    ? publisherState.allIds
    : [...publisherState.allIds, titleId];

  return {
    ...state,
    [collectpubId]: {
      ...publisherState,
      byId: {
        ...publisherState.byId,
        [titleId]: createTitleState({ ...existingData, ...title }),
      },
      allIds: newAllIds,
    },
  };
};

// Update single title - SUCCESS
const comicbooklistSuccessUpdate = (state: State, action: StoreAction): State => 
  comicbooklistSuccess(state, action);

// Delete single title - SUCCESS
const comicbooklistSuccessDelete = (state: State, action: StoreAction): State => {
  const { id = '' } = action.payload || {};
  
  const collectpubId = findPublisherIdByTitleId(state, id);
  
  if (!collectpubId) return state;

  const publisherState = state[collectpubId];
  const { [id]: _deleted, ...remainingById } = publisherState.byId;
  const newAllIds = publisherState.allIds.filter(titleId => titleId !== id);

  return {
    ...state,
    [collectpubId]: {
      ...publisherState,
      byId: remainingById,
      allIds: newAllIds,
    },
  };
};

// Fetch/Create/Update/Delete single title - ERROR
const comicbooklistError = (state: State, action: StoreAction): State => {
  const { id = '', comicbooklist } = action.payload || {};
  
  const collectpubId = comicbooklist?.collectpubId || findPublisherIdByTitleId(state, id);
  
  if (!collectpubId) return state;

  const publisherState = state[collectpubId];
  
  if (!publisherState?.byId?.[id]) return state;

  return {
    ...state,
    [collectpubId]: {
      ...publisherState,
      byId: updateTitleInState(publisherState.byId, id, {
        isLoading: false,
        error: errorText(action.err),
      }),
    },
  };
};

const handlers: Record<string, Handler> = {
  [REQ_COMIC_BOOK_TITLES_PENDING]: comicbooklistsPending,
  [REQ_COMIC_BOOK_TITLES_SUCCESS]: comicbooklistsSuccess,
  [REQ_COMIC_BOOK_TITLES_ERROR]: comicbooklistsError,
  [REQ_COMIC_BOOK_TITLE_PENDING]: comicbooklistPending,
  [REQ_COMIC_BOOK_TITLE_SUCCESS]: comicbooklistSuccess,
  [REQ_COMIC_BOOK_TITLE_ERROR]: comicbooklistError,
  [ADD_COMIC_BOOK_TITLE_PENDING]: comicbooklistPending,
  [ADD_COMIC_BOOK_TITLE_SUCCESS]: comicbooklistSuccess,
  [ADD_COMIC_BOOK_TITLE_ERROR]: comicbooklistError,
  [UPDATE_COMIC_BOOK_TITLE_PENDING]: comicbooklistPending,
  [UPDATE_COMIC_BOOK_TITLE_SUCCESS]: comicbooklistSuccessUpdate,
  [UPDATE_COMIC_BOOK_TITLE_ERROR]: comicbooklistError,
  [DELETE_COMIC_BOOK_TITLE_PENDING]: comicbooklistPending,
  [DELETE_COMIC_BOOK_TITLE_SUCCESS]: comicbooklistSuccessDelete,
  [DELETE_COMIC_BOOK_TITLE_ERROR]: comicbooklistError,
};

/** Titles, by publisher */
const reducer = (state: State = initialState, action: StoreAction): State => {
  const handler = handlers[action.type];
  if (!handler) return state;
  try {
    return handler(state, action);
  } catch (error) {
    console.error(`Error in reducer handler for action type "${action.type}":`, error);
    return state;
  }
};

export default reducer;