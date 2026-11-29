import { v4 as uuidv4 } from 'uuid';
import API from '../../API';
import { COVER_CHECKS_MS } from '../../constants/covers';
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
import { STORE_CACHE_MS } from '../../constants/store';
import { toNumberOrNull } from '../../utils/forms';
import { apiCall, APICallResult, APIThunk } from '../helpers/apiCall';
import type { StoreAction } from '../helpers/types';
import type { RootState } from '../index';
import type { ThunkAction } from 'redux-thunk';

export type { WishlistComic } from '../entities';

/** A wish list comic as the forms have it: every field is text */
export interface WishlistForm {
  comicBookTitle: string;
  comicIssue: string;
  comicBookVolume: string;
  comicBookYear: string;
  comicBookPublisher: string;
  comicBookCover: string;
  type: string;
}

/** A wish list comic's state in the store */
type WishlistComicState = RootState['wishlists'][string]['byId'][string];
type WishlistsState = RootState['wishlists'][string];



const getUserId = (): string => {
  const userId = localStorage.getItem('id');
  return userId || '';
};

const isCached = (loadedAt: number): boolean => 
  loadedAt > 0 && Date.now() - loadedAt < STORE_CACHE_MS;

const getUserWishlists = (state: RootState, userId: string): WishlistsState | null =>
  state?.wishlists?.[userId] || null;

const findWishlistState = (state: RootState, id: string): WishlistComicState | null => {
  if (!state?.wishlists) return null;
  
  const users = Object.values(state.wishlists);
  
  for (const user of users) {
    const wishlistState = user?.byId?.[id];
    if (wishlistState) return wishlistState;
  }
  
  return null;
};

const shouldFetchUserWishlists = (state: RootState, userId: string): boolean => {
  const userWishlists = getUserWishlists(state, userId);
  
  if (!userWishlists) return true;
  if (userWishlists.isLoading) return false;
  
  return !isCached(userWishlists.loadedAt);
};

const shouldFetchWishlist = (state: RootState, id: string): boolean => {
  const wishlistState = findWishlistState(state, id);
  
  if (!wishlistState) return true;
  if (wishlistState.isLoading) return false;
  
  return !isCached(wishlistState.loadedAt);
};

const validateWishlistComic = (wishlist: Partial<WishlistForm>): void => {
  if (!wishlist.comicBookTitle?.trim()) {
    throw new Error('Comic book title is required');
  }
  
  if (!wishlist.comicIssue?.trim()) {
    throw new Error('Comic issue is required');
  }
};

export const fetchWishlists = (): APIThunk => {
  const userId = getUserId();
  
  return apiCall({
    types: [
      REQ_WISHLIST_COMICS_PENDING,
      REQ_WISHLIST_COMICS_SUCCESS,
      REQ_WISHLIST_COMICS_ERROR,
    ],
    callAPI: () => API.get(`/wishlist/signups/${userId}`),  // ✅ Added /signups
    shouldCallAPI: (state) => shouldFetchUserWishlists(state, userId),
    payload: { userId },
  });
};

export const fetchWishlist = (id: string): APIThunk => {
  if (!id?.trim()) {
    throw new Error('Wishlist ID is required');
  }

  return apiCall({
    types: [
      REQ_WISHLIST_COMIC_PENDING,
      REQ_WISHLIST_COMIC_SUCCESS,
      REQ_WISHLIST_COMIC_ERROR,
    ],
    callAPI: () => API.get(`/wishlist/${id}`),
    shouldCallAPI: (state) => shouldFetchWishlist(state, id),
    payload: { id },
  });
};

export const createWishlist = (
  wishlist: WishlistForm,
  id: string = uuidv4()
): APIThunk => {
  validateWishlistComic(wishlist);
  
  const userId = getUserId();
  
  // ✅ Map userId to wishUsersId for the API
  const apiData = {
    id,
    comicBookTitle: wishlist.comicBookTitle,
    comicIssue: wishlist.comicIssue,
    comicBookVolume: wishlist.comicBookVolume,
    comicBookYear: wishlist.comicBookYear,
    comicBookPublisher: wishlist.comicBookPublisher,
    comicBookCover: wishlist.comicBookCover,
    type: wishlist.type,
    wishUsersId: userId,  // ✅ Map userId → wishUsersId
  };
  
  console.log('📤 Creating wishlist with data:', apiData);
  
  return apiCall({
    types: [
      ADD_WISHLIST_COMIC_PENDING,
      ADD_WISHLIST_COMIC_SUCCESS,
      ADD_WISHLIST_COMIC_ERROR,
    ],
    callAPI: () => API.post('/wishlist/', apiData),  // ✅ Send mapped data
    payload: { 
      id,
      userId,
      wishlist: {
        id,
        comicBookTitle: wishlist.comicBookTitle,
        comicIssue: toNumberOrNull(wishlist.comicIssue),
        comicBookVolume: toNumberOrNull(wishlist.comicBookVolume),
        comicBookYear: toNumberOrNull(wishlist.comicBookYear),
        comicBookPublisher: wishlist.comicBookPublisher,
        comicBookCover: wishlist.comicBookCover || null,
        type: wishlist.type,
        wishUsersId: userId,
      },
    },
  });
};

/** Loads one wish list item from the API, even if a copy is cached */
export const refreshWishlist = (id: string): APIThunk => apiCall({
  types: [
    REQ_WISHLIST_COMIC_PENDING,
    REQ_WISHLIST_COMIC_SUCCESS,
    REQ_WISHLIST_COMIC_ERROR,
  ],
  callAPI: () => API.get(`/wishlist/${id}`),
  payload: { id },
});

/**
 * Checks back with the API for a cover found after the add, so it appears on
 * its own, without reloading. Stops as soon as the item has a cover. Lives in
 * the store, not a page, so it carries on if the collector moves from Search
 * to the Wish List.
 */
export const awaitCover = (
  id: string,
  delays: number[] = COVER_CHECKS_MS
): ThunkAction<void, RootState, undefined, StoreAction> => (dispatch, getState) => {
    delays.forEach(delay => {
      setTimeout(() => {
        if (!findWishlistState(getState(), id)?.data?.comicBookCover) dispatch(refreshWishlist(id));
      }, delay);
    });
  };

/**
 * Adds a comic to the wish list. Without a cover, the API looks one up on
 * Comic Vine; awaitCover brings it into the page once it's found.
 */
export const addToWishlist = (
  wishlist: WishlistForm
): ThunkAction<Promise<APICallResult | undefined>, RootState, undefined, StoreAction> => async dispatch => {
    const id = uuidv4();
    const outcome = await dispatch(createWishlist(wishlist, id));
    if (outcome?.ok && !wishlist.comicBookCover?.trim()) {
      dispatch(awaitCover(id));
    }
    return outcome;
  };

export const updateWishlist = (wishlist: Partial<WishlistForm> & { id: string; userId?: string }): APIThunk => {
  validateWishlistComic(wishlist);
  
  const {
    id,
    comicBookTitle,
    comicIssue,
    comicBookVolume,
    comicBookYear,
    comicBookPublisher,
    comicBookCover,
    type,
    userId,  // ✅ Get userId
  } = wishlist;

  // ✅ Map userId to wishUsersId for the API
  const apiData = {
    comicBookTitle: comicBookTitle?.trim(),
    comicIssue: comicIssue?.trim(),
    comicBookVolume: comicBookVolume?.trim(),
    comicBookYear: comicBookYear?.trim(),
    comicBookPublisher: comicBookPublisher?.trim(),
    comicBookCover: comicBookCover?.trim(),
    type: type?.trim(),
    wishUsersId: userId,  // ✅ Map userId → wishUsersId
  };

  return apiCall({
    types: [
      UPDATE_WISHLIST_COMIC_PENDING,
      UPDATE_WISHLIST_COMIC_SUCCESS,
      UPDATE_WISHLIST_COMIC_ERROR,
    ],
    callAPI: () => API.put(`/wishlist/${id}`, apiData),  // ✅ Send mapped data
    payload: { id },
  });
};

export const deleteWishlist = (id: string): APIThunk => {
  if (!id?.trim()) {
    throw new Error('Wishlist ID is required');
  }

  return apiCall({
    types: [
      DELETE_WISHLIST_COMIC_PENDING,
      DELETE_WISHLIST_COMIC_SUCCESS,
      DELETE_WISHLIST_COMIC_ERROR,
    ],
    callAPI: () => API.delete(`/wishlist/${id}`, { params: { id } }),
    payload: { id },
  });
};

export default fetchWishlists;