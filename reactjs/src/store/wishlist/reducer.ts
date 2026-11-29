import {
  REQ_WISHLIST_COMICS_PENDING,
  REQ_WISHLIST_COMICS_SUCCESS,
  REQ_WISHLIST_COMICS_ERROR,
  REQ_WISHLIST_COMIC_PENDING,
  REQ_WISHLIST_COMIC_SUCCESS,
  REQ_WISHLIST_COMIC_ERROR,
  ADD_WISHLIST_COMIC_PENDING,
  ADD_WISHLIST_COMIC_SUCCESS,
  ADD_WISHLIST_COMIC_ERROR,
  UPDATE_WISHLIST_COMIC_PENDING,
  UPDATE_WISHLIST_COMIC_SUCCESS,
  UPDATE_WISHLIST_COMIC_ERROR,
  DELETE_WISHLIST_COMIC_PENDING,
  DELETE_WISHLIST_COMIC_SUCCESS,
  DELETE_WISHLIST_COMIC_ERROR,
} from '../actionTypes';

import { parseWishlist, parseWishlistComic, WishlistComic } from '../entities';
import { errorText } from '../helpers/errors';
import type { RequestStatus, StoreAction } from '../helpers/types';

interface WishlistComicState extends RequestStatus {
  data: WishlistComic;
}

export interface WishlistsState extends RequestStatus {
  byId: Record<string, WishlistComicState>;
  allIds: string[];
}

/** Each person's wish list, by user id */
export interface State {
  [userId: string]: WishlistsState;
}

/** A wish list comic with nothing filled in yet, until the API replies */
const emptyWishlistComic = (id: string, wishUsersId: string): WishlistComic => ({
  id,
  comicBookTitle: null,
  comicIssue: null,
  comicBookVolume: null,
  comicBookYear: null,
  comicBookPublisher: null,
  comicBookCover: null,
  type: '',
  wishUsersId,
});

type Handler = (state: State, action: StoreAction) => State;

const initialUserState: WishlistsState = {
  byId: {},
  allIds: [],
  loadedAt: 0,
  isLoading: false,
  error: null,
};

const initialState: State = {};

const getUserState = (state: State, userId: string): WishlistsState =>
  state[userId] || initialUserState;

const findUserIdByWishlistId = (state: State, id: string): string | null => {
  const userIds = Object.keys(state);
  
  for (const userId of userIds) {
    const userState = state[userId];
    if (userState?.byId?.[id]) {
      return userId;
    }
  }
  
  return null;
};

const createWishlistComicState = (
  data: WishlistComic,
  isLoading = false
): WishlistComicState => ({
  data,
  isLoading,
  loadedAt: Date.now(),
  error: null,
});

const updateWishlistComicInState = (
  byId: Record<string, WishlistComicState>,
  id: string,
  updates: Partial<WishlistComicState>
): Record<string, WishlistComicState> => {
  const existingWishlist = byId[id];
  
  if (!existingWishlist) {
    return byId;
  }
  
  return {
    ...byId,
    [id]: {
      ...existingWishlist,
      ...updates,
    },
  };
};

// Fetch all wishlists for a user - PENDING
const wishlistsPending = (state: State, action: StoreAction): State => {
  const { userId = '' } = action.payload || {};
  
  if (!userId) return state;
  
  const userState = getUserState(state, userId);

  return {
    ...state,
    [userId]: {
      ...userState,
      isLoading: true,
      error: null,
    },
  };
};

// Fetch all wishlists for a user - SUCCESS
const wishlistsSuccess = (state: State, action: StoreAction): State => {
  const { userId = '' } = action.payload || {};
  
  if (!userId) return state;
  
  const wishlists = parseWishlist(action.data);
  const userState = getUserState(state, userId);
  const now = Date.now();

  const newById = {
    ...userState.byId,
    ...Object.fromEntries(wishlists.map(wishlist => [wishlist.id, createWishlistComicState(wishlist)])),
  };

  const newAllIds = Array.from(new Set([
    ...userState.allIds,
    ...wishlists.map(wishlist => wishlist.id),
  ]));

  return {
    ...state,
    [userId]: {
      byId: newById,
      allIds: newAllIds,
      loadedAt: now,
      isLoading: false,
      error: null,
    },
  };
};

// Fetch all wishlists for a user - ERROR
const wishlistsError = (state: State, action: StoreAction): State => {
  const { userId = '' } = action.payload || {};
  
  if (!userId) return state;
  
  const userState = getUserState(state, userId);

  return {
    ...state,
    [userId]: {
      ...userState,
      isLoading: false,
      error: errorText(action.err),
    },
  };
};

// Fetch/Create/Update single wishlist - PENDING
const wishlistPending = (state: State, action: StoreAction): State => {
  const { id = '', wishlist, userId: owner } = action.payload || {};
  
  const userId = owner || findUserIdByWishlistId(state, id);

  if (!userId) return state;

  const userState = getUserState(state, userId);
  const existingWishlist = userState.byId[id];
  const wishlistData: WishlistComic = existingWishlist?.data ?? { ...emptyWishlistComic(id, userId), ...wishlist };

  return {
    ...state,
    [userId]: {
      ...userState,
      byId: {
        ...userState.byId,
        [id]: {
          data: wishlistData,
          isLoading: true,
          loadedAt: existingWishlist?.loadedAt || 0,
          error: null,
        },
      },
    },
  };
};

// Fetch/Create single wishlist - SUCCESS
const wishlistSuccess = (state: State, action: StoreAction): State => {
  const { id = '' } = action.payload || {};
  // A create replies with just the id, so the comic saved when it was sent stays
  const wishlist = parseWishlistComic(action.data);
  // Wish lists are filed under their owner (wishUsersId in the API)
  const userId =
    wishlist?.wishUsersId ||
    action.payload?.userId ||
    findUserIdByWishlistId(state, id) ||
    '';

  if (!userId) return state;

  const userState = getUserState(state, userId);
  const saved = wishlist ?? userState.byId[id]?.data;

  if (!saved) return state;

  const newAllIds = userState.allIds.includes(id)
    ? userState.allIds
    : [...userState.allIds, id];

  return {
    ...state,
    [userId]: {
      ...userState,
      byId: {
        ...userState.byId,
        [id]: createWishlistComicState(saved),
      },
      allIds: newAllIds,
    },
  };
};

// Update single wishlist - SUCCESS
const wishlistSuccessUpdate = (state: State, action: StoreAction): State =>
  wishlistSuccess(state, action);

// Delete single wishlist - SUCCESS
const wishlistSuccessDelete = (state: State, action: StoreAction): State => {
  const { id = '' } = action.payload || {};
  
  const userId = findUserIdByWishlistId(state, id);
  
  if (!userId) return state;

  const userState = state[userId];
  const { [id]: _deleted, ...remainingById } = userState.byId;
  const newAllIds = userState.allIds.filter(wishlistId => wishlistId !== id);

  return {
    ...state,
    [userId]: {
      ...userState,
      byId: remainingById,
      allIds: newAllIds,
    },
  };
};

// Fetch/Create/Update/Delete single wishlist - ERROR
const wishlistError = (state: State, action: StoreAction): State => {
  const { id = '', userId: owner } = action.payload || {};
  
  const userId = owner || findUserIdByWishlistId(state, id);
  
  if (!userId) return state;

  const userState = state[userId];
  
  if (!userState?.byId?.[id]) return state;

  return {
    ...state,
    [userId]: {
      ...userState,
      byId: updateWishlistComicInState(userState.byId, id, {
        isLoading: false,
        error: errorText(action.err),
      }),
    },
  };
};

const handlers: Record<string, Handler> = {
  [REQ_WISHLIST_COMICS_PENDING]: wishlistsPending,
  [REQ_WISHLIST_COMICS_SUCCESS]: wishlistsSuccess,
  [REQ_WISHLIST_COMICS_ERROR]: wishlistsError,
  [REQ_WISHLIST_COMIC_PENDING]: wishlistPending,
  [REQ_WISHLIST_COMIC_SUCCESS]: wishlistSuccess,
  [REQ_WISHLIST_COMIC_ERROR]: wishlistError,
  [ADD_WISHLIST_COMIC_PENDING]: wishlistPending,
  [ADD_WISHLIST_COMIC_SUCCESS]: wishlistSuccess,
  [ADD_WISHLIST_COMIC_ERROR]: wishlistError,
  [UPDATE_WISHLIST_COMIC_PENDING]: wishlistPending,
  [UPDATE_WISHLIST_COMIC_SUCCESS]: wishlistSuccessUpdate,
  [UPDATE_WISHLIST_COMIC_ERROR]: wishlistError,
  [DELETE_WISHLIST_COMIC_PENDING]: wishlistPending,
  [DELETE_WISHLIST_COMIC_SUCCESS]: wishlistSuccessDelete,
  [DELETE_WISHLIST_COMIC_ERROR]: wishlistError,
};

/** Wish lists, by user */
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