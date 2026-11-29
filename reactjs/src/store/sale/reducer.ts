import {
  REQ_SALE_COMICS_PENDING,
  REQ_SALE_COMICS_SUCCESS,
  REQ_SALE_COMICS_ERROR,
  REQ_SALE_COMIC_PENDING,
  REQ_SALE_COMIC_SUCCESS,
  REQ_SALE_COMIC_ERROR,
  ADD_SALE_COMIC_PENDING,
  ADD_SALE_COMIC_SUCCESS,
  ADD_SALE_COMIC_ERROR,
  UPDATE_SALE_COMIC_PENDING,
  UPDATE_SALE_COMIC_SUCCESS,
  UPDATE_SALE_COMIC_ERROR,
  DELETE_SALE_COMIC_PENDING,
  DELETE_SALE_COMIC_SUCCESS,
  DELETE_SALE_COMIC_ERROR,
} from '../actionTypes';

import { parseSale, parseSales, SaleComic } from '../entities';
import { errorText } from '../helpers/errors';
import type { RequestStatus, StoreAction } from '../helpers/types';

interface SaleComicState extends RequestStatus {
  data: SaleComic;
}

interface SalesStateByUser extends RequestStatus {
  byId: Record<string, SaleComicState>;
  allIds: string[];
}

/** Each seller's listings, by user id */
export interface SalesState {
  [userId: string]: SalesStateByUser;
}

/** A listing with nothing filled in yet, until the API replies */
const emptySale = (id: string): SaleComic => ({
  id,
  comicBookTitle: null,
  comicIssue: null,
  comicBookVolume: null,
  comicBookYear: null,
  comicBookPublisher: null,
  comicBookCover: null,
  type: null,
  price: null,
  comicCondition: null,
  saleUsersId: null,
});

type Handler = (state: SalesState, action: StoreAction) => SalesState;

const initialUserState: SalesStateByUser = {
  byId: {},
  allIds: [],
  loadedAt: 0,
  isLoading: false,
  error: null,
};

const initialState: SalesState = {};

const getUserState = (state: SalesState, userId: string): SalesStateByUser => {
  return state[userId] || initialUserState;
};

const createSaleComicState = (data: SaleComic, isLoading = false): SaleComicState => ({
  data,
  isLoading,
  loadedAt: Date.now(),
  error: null,
});

const updateSaleComicInState = (
  byId: Record<string, SaleComicState>,
  id: string,
  updates: Partial<SaleComicState>
): Record<string, SaleComicState> => ({
  ...byId,
  [id]: {
    ...byId[id],
    ...updates,
  },
});

// Fetch all sales for a user - PENDING
const salesPending = (state: SalesState, action: StoreAction): SalesState => {
  const { userId = '' } = action.payload || {};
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

// Fetch all sales for a user - SUCCESS
const salesSuccess = (state: SalesState, action: StoreAction): SalesState => {
  const { userId = '' } = action.payload || {};
  const sales = parseSales(action.data);
  const userState = getUserState(state, userId);
  const now = Date.now();

  const newById = {
    ...userState.byId,
    ...Object.fromEntries(sales.map(sale => [sale.id, createSaleComicState(sale)])),
  };

  const newAllIds = Array.from(new Set([
    ...userState.allIds,
    ...sales.map(sale => sale.id),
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

// Fetch all sales for a user - ERROR
const salesError = (state: SalesState, action: StoreAction): SalesState => {
  const { userId = '' } = action.payload || {};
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

// Fetch/Create/Update single sale - PENDING
const salePending = (state: SalesState, action: StoreAction): SalesState => {
  const { id = '', sale, userId: owner } = action.payload || {};
  
  // Find the user that contains this sale
  const userId = owner || 
    Object.keys(state).find(key => state[key].byId[id]) || '';

  if (!userId) return state;

  const userState = getUserState(state, userId);
  const existingSale: SaleComic = userState.byId[id]?.data ?? { ...emptySale(id), ...sale };

  return {
    ...state,
    [userId]: {
      ...userState,
      byId: updateSaleComicInState(userState.byId, id, {
        data: existingSale,
        isLoading: true,
        error: null,
      }),
    },
  };
};

// Fetch/Create single sale - SUCCESS
const saleSuccess = (state: SalesState, action: StoreAction): SalesState => {
  const { id = '' } = action.payload || {};
  // A create replies with just the id, so the listing saved when it was sent stays
  const sale = parseSale(action.data);
  // Sales are filed under their seller (saleUsersId in the API)
  const userId =
    sale?.saleUsersId ||
    action.payload?.userId ||
    Object.keys(state).find(key => state[key].byId[id]) ||
    '';

  if (!userId) return state;

  const userState = getUserState(state, userId);
  const saved = sale ?? userState.byId[id]?.data;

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
        [id]: createSaleComicState(saved),
      },
      allIds: newAllIds,
    },
  };
};

// Update single sale - SUCCESS
const saleSuccessUpdate = (state: SalesState, action: StoreAction): SalesState => {
  return saleSuccess(state, action);
};

// Delete single sale - SUCCESS
const saleSuccessDelete = (state: SalesState, action: StoreAction): SalesState => {
  const { id = '' } = action.payload || {};
  
  // Find the user that contains this sale
  const userId = Object.keys(state).find(key => state[key].byId[id]);
  
  if (!userId) return state;

  const userState = state[userId];
  const { [id]: deletedSale, ...remainingById } = userState.byId;
  const newAllIds = userState.allIds.filter(saleId => saleId !== id);

  return {
    ...state,
    [userId]: {
      ...userState,
      byId: remainingById,
      allIds: newAllIds,
    },
  };
};

// Fetch/Create/Update/Delete single sale - ERROR
const saleError = (state: SalesState, action: StoreAction): SalesState => {
  const { id = '' } = action.payload || {};
  
  // Find the user that contains this sale
  const userId = Object.keys(state).find(key => state[key].byId[id]);
  
  if (!userId) return state;

  const userState = state[userId];

  return {
    ...state,
    [userId]: {
      ...userState,
      byId: updateSaleComicInState(userState.byId, id, {
        isLoading: false,
        error: errorText(action.err),
      }),
    },
  };
};

const handlers: Record<string, Handler> = {
  [REQ_SALE_COMICS_PENDING]: salesPending,
  [REQ_SALE_COMICS_SUCCESS]: salesSuccess,
  [REQ_SALE_COMICS_ERROR]: salesError,
  [REQ_SALE_COMIC_PENDING]: salePending,
  [REQ_SALE_COMIC_SUCCESS]: saleSuccess,
  [REQ_SALE_COMIC_ERROR]: saleError,
  [ADD_SALE_COMIC_PENDING]: salePending,
  [ADD_SALE_COMIC_SUCCESS]: saleSuccess,
  [ADD_SALE_COMIC_ERROR]: saleError,
  [UPDATE_SALE_COMIC_PENDING]: salePending,
  [UPDATE_SALE_COMIC_SUCCESS]: saleSuccessUpdate,
  [UPDATE_SALE_COMIC_ERROR]: saleError,
  [DELETE_SALE_COMIC_PENDING]: salePending,
  [DELETE_SALE_COMIC_SUCCESS]: saleSuccessDelete,
  [DELETE_SALE_COMIC_ERROR]: saleError,
};

/** Sale listings, by seller */
const reducer = (state: SalesState = initialState, action: StoreAction): SalesState => {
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