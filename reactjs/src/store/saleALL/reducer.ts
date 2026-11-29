import {
  REQ_SALE_ALL_COMICS_PENDING,
  REQ_SALE_ALL_COMICS_SUCCESS,
  REQ_SALE_ALL_COMICS_ERROR,
} from '../actionTypes';

import { parseSales, SaleComic } from '../entities';
import { errorText } from '../helpers/errors';
import type { RequestStatus, StoreAction } from '../helpers/types';

interface SaleComicState extends RequestStatus {
  data: SaleComic;
}

export interface SalesAllState extends RequestStatus {
  byId: Record<string, SaleComicState>;
  allIds: string[];
}

type Handler = (state: SalesAllState, action: StoreAction) => SalesAllState;

const initialState: SalesAllState = {
  byId: {},
  allIds: [],
  loadedAt: 0,
  isLoading: false,
  error: null,
};

const createSaleComicState = (data: SaleComic): SaleComicState => ({
  data,
  isLoading: false,
  loadedAt: Date.now(),
  error: null,
});

// Fetch all sales - PENDING
const salesAllPending = (state: SalesAllState): SalesAllState => {
  
  return {
    ...state,
    isLoading: true,
    error: null,
  };
};

// Fetch all sales - SUCCESS
const salesAllSuccess = (state: SalesAllState, action: StoreAction): SalesAllState => {
  const sales = parseSales(action.data);
  const now = Date.now();
  
  // Replace the list with what the server returned, so deleted listings
  // disappear (merging kept them until the page was refreshed)
  const newById = Object.fromEntries(sales.map(sale => [sale.id, createSaleComicState(sale)]));
  
  const newAllIds = sales.map(sale => sale.id);

  return {
    ...state,
    byId: newById,
    allIds: newAllIds,
    loadedAt: now,
    isLoading: false,
    error: null,
  };
};

// Fetch all sales - ERROR
const salesAllError = (state: SalesAllState, action: StoreAction): SalesAllState => {
  
  return {
    ...state,
    isLoading: false,
    error: errorText(action.err, 'Failed to fetch all sales'),
  };
};

const handlers: Record<string, Handler> = {
  [REQ_SALE_ALL_COMICS_PENDING]: salesAllPending,
  [REQ_SALE_ALL_COMICS_SUCCESS]: salesAllSuccess,
  [REQ_SALE_ALL_COMICS_ERROR]: salesAllError,
};

/** Every seller's listings, for Home */
const reducer = (state: SalesAllState = initialState, action: StoreAction): SalesAllState => {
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