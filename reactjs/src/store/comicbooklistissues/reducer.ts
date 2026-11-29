import {
  REQ_COMIC_BOOKS_PENDING,
  REQ_COMIC_BOOKS_SUCCESS,
  REQ_COMIC_BOOKS_ERROR,
  REQ_COMIC_BOOK_PENDING,
  REQ_COMIC_BOOK_SUCCESS,
  REQ_COMIC_BOOK_ERROR,
  ADD_COMIC_BOOK_PENDING,
  ADD_COMIC_BOOK_SUCCESS,
  ADD_COMIC_BOOK_ERROR,
  UPDATE_COMIC_BOOK_PENDING,
  UPDATE_COMIC_BOOK_SUCCESS,
  UPDATE_COMIC_BOOK_ERROR,
  DELETE_COMIC_BOOK_PENDING,
  DELETE_COMIC_BOOK_SUCCESS,
  DELETE_COMIC_BOOK_ERROR,
} from '../actionTypes';

import { ComicBook, parseComicBook, parseComicBooks } from '../entities';
import { errorText } from '../helpers/errors';
import type { RequestStatus, StoreAction } from '../helpers/types';

interface ComicBookState extends RequestStatus {
  data: ComicBook;
}

interface ComicBooksState extends RequestStatus {
  byId: Record<string, ComicBookState>;
  allIds: string[];
}

/** Each title's issues, by title id */
export interface State {
  [titleID: string]: ComicBooksState;
}

type Handler = (state: State, action: StoreAction) => State;

const initialTitleState: ComicBooksState = {
  byId: {},
  allIds: [],
  loadedAt: 0,
  isLoading: false,
  error: null,
};

const initialState: State = {};

const getTitleState = (state: State, titleID: string): ComicBooksState =>
  state[titleID] || initialTitleState;

const findTitleIdByComicBookId = (state: State, id: string): string | null => {
  const titleIds = Object.keys(state);
  
  for (const titleId of titleIds) {
    const title = state[titleId];
    if (title?.byId?.[id]) {
      return titleId;
    }
  }
  
  return null;
};

const createComicBookState = (
  data: ComicBook,
  isLoading = false
): ComicBookState => ({
  data,
  isLoading,
  loadedAt: Date.now(),
  error: null,
});

const updateComicBookInState = (
  byId: Record<string, ComicBookState>,
  id: string,
  updates: Partial<ComicBookState>
): Record<string, ComicBookState> => {
  const existingComicBook = byId[id];
  
  if (!existingComicBook) {
    return byId;
  }
  
  return {
    ...byId,
    [id]: {
      ...existingComicBook,
      ...updates,
    },
  };
};

// Fetch all comic books for a title - PENDING
const comicbooklistissuesPending = (state: State, action: StoreAction): State => {
  const { titleID = '' } = action.payload || {};
  
  if (!titleID) return state;
  
  const titleState = getTitleState(state, titleID);

  return {
    ...state,
    [titleID]: {
      ...titleState,
      isLoading: true,
      error: null,
    },
  };
};

// Fetch all comic books for a title - SUCCESS
const comicbooklistissuesSuccess = (state: State, action: StoreAction): State => {
  const { titleID = '' } = action.payload || {};
  
  if (!titleID) return state;
  
  const comicBooks = parseComicBooks(action.data);
  const titleState = getTitleState(state, titleID);
  const now = Date.now();

  const newById = {
    ...titleState.byId,
    ...Object.fromEntries(comicBooks.map(comicBook => [comicBook.id, createComicBookState(comicBook)])),
  };

  const newAllIds = Array.from(new Set([
    ...titleState.allIds,
    ...comicBooks.map(comicBook => comicBook.id),
  ]));

  return {
    ...state,
    [titleID]: {
      byId: newById,
      allIds: newAllIds,
      loadedAt: now,
      isLoading: false,
      error: null,
    },
  };
};

// Fetch all comic books for a title - ERROR
const comicbooklistissuesError = (state: State, action: StoreAction): State => {
  const { titleID = '' } = action.payload || {};
  
  if (!titleID) return state;
  
  const titleState = getTitleState(state, titleID);

  return {
    ...state,
    [titleID]: {
      ...titleState,
      isLoading: false,
      error: errorText(action.err),
    },
  };
};

// Fetch/Create/Update single comic book - PENDING
const comicbooklistissuePending = (state: State, action: StoreAction): State => {
  const { id = '', comicbooklistissue } = action.payload || {};
  
  const titleID = comicbooklistissue?.titleID || findTitleIdByComicBookId(state, id);

  if (!titleID) return state;

  const titleState = getTitleState(state, titleID);
  const existingComicBook = titleState.byId[id];
  const comicBookData: ComicBook = existingComicBook?.data ?? {
    id,
    title: comicbooklistissue?.title ?? '',
    comicIssue: null,
    author: null,
    penciler: null,
    coverartist: null,
    inker: null,
    volume: null,
    year: null,
    type: comicbooklistissue?.type ?? '',
    comicBookCover: null,
    titleID,
  };

  return {
    ...state,
    [titleID]: {
      ...titleState,
      byId: {
        ...titleState.byId,
        [id]: {
          data: comicBookData,
          isLoading: true,
          loadedAt: existingComicBook?.loadedAt || 0,
          error: null,
        },
      },
    },
  };
};

// Fetch/Create single comic book - SUCCESS
const comicbooklistissueSuccess = (state: State, action: StoreAction): State => {
  const comicBook = parseComicBook(action.data);
  
  if (!comicBook) return state;
  
  // ✅ FIX: Use the ID from the comic book data, not from payload
  const comicBookId = comicBook.id;
  const { titleID } = comicBook;
  
  const titleState = getTitleState(state, titleID);
  const existingData = titleState.byId[comicBookId]?.data;

  const newAllIds = titleState.allIds.includes(comicBookId)
    ? titleState.allIds
    : [...titleState.allIds, comicBookId];

  return {
    ...state,
    [titleID]: {
      ...titleState,
      byId: {
        ...titleState.byId,
        [comicBookId]: createComicBookState({ ...existingData, ...comicBook }),
      },
      allIds: newAllIds,
    },
  };
};

// Update single comic book - SUCCESS
const comicbooklistissueSuccessUpdate = (state: State, action: StoreAction): State =>
  comicbooklistissueSuccess(state, action);

// Delete single comic book - SUCCESS
const comicbooklistissueSuccessDelete = (state: State, action: StoreAction): State => {
  const { id = '' } = action.payload || {};
  
  const titleID = findTitleIdByComicBookId(state, id);
  
  if (!titleID) return state;

  const titleState = state[titleID];
  const { [id]: _deleted, ...remainingById } = titleState.byId;
  const newAllIds = titleState.allIds.filter(comicBookId => comicBookId !== id);

  return {
    ...state,
    [titleID]: {
      ...titleState,
      byId: remainingById,
      allIds: newAllIds,
    },
  };
};

// Fetch/Create/Update/Delete single comic book - ERROR
const comicbooklistissueError = (state: State, action: StoreAction): State => {
  const { id = '', comicbooklistissue } = action.payload || {};
  
  const titleID = comicbooklistissue?.titleID || findTitleIdByComicBookId(state, id);
  
  if (!titleID) return state;

  const titleState = state[titleID];
  
  if (!titleState?.byId?.[id]) return state;

  return {
    ...state,
    [titleID]: {
      ...titleState,
      byId: updateComicBookInState(titleState.byId, id, {
        isLoading: false,
        error: errorText(action.err),
      }),
    },
  };
};

const handlers: Record<string, Handler> = {
  [REQ_COMIC_BOOKS_PENDING]: comicbooklistissuesPending,
  [REQ_COMIC_BOOKS_SUCCESS]: comicbooklistissuesSuccess,
  [REQ_COMIC_BOOKS_ERROR]: comicbooklistissuesError,
  [REQ_COMIC_BOOK_PENDING]: comicbooklistissuePending,
  [REQ_COMIC_BOOK_SUCCESS]: comicbooklistissueSuccess,
  [REQ_COMIC_BOOK_ERROR]: comicbooklistissueError,
  [ADD_COMIC_BOOK_PENDING]: comicbooklistissuePending,
  [ADD_COMIC_BOOK_SUCCESS]: comicbooklistissueSuccess,
  [ADD_COMIC_BOOK_ERROR]: comicbooklistissueError,
  [UPDATE_COMIC_BOOK_PENDING]: comicbooklistissuePending,
  [UPDATE_COMIC_BOOK_SUCCESS]: comicbooklistissueSuccessUpdate,
  [UPDATE_COMIC_BOOK_ERROR]: comicbooklistissueError,
  [DELETE_COMIC_BOOK_PENDING]: comicbooklistissuePending,
  [DELETE_COMIC_BOOK_SUCCESS]: comicbooklistissueSuccessDelete,
  [DELETE_COMIC_BOOK_ERROR]: comicbooklistissueError,
};

/** Comic book issues, by title */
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