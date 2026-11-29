import { v4 as uuidv4 } from 'uuid';
import API from '../../API';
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
import { STORE_CACHE_MS } from '../../constants/store';
import { toNumberOrNull } from '../../utils/forms';
import { apiCall, APIThunk } from '../helpers/apiCall';
import type { RootState } from '../index';

export type { SaleComic } from '../entities';

/** A listing as the sale form has it: every field is text */
export interface SaleForm {
  comicBookTitle: string;
  comicIssue: string;
  comicBookVolume: string;
  comicBookYear: string;
  comicBookPublisher: string;
  comicBookCover: string;
  type: string;
  /** Dollars, e.g. "12.50"; blank for no price */
  price: string;
  comicCondition: string;
  /** The seller */
  userId: string;
}



const getUserId = (): string => {
  const userId = localStorage.getItem('id');
  return userId || '';
};

const isCached = (loadedAt: number): boolean => {
  return loadedAt > 0 && Date.now() - loadedAt < STORE_CACHE_MS;
};

const shouldFetchUserSales = (state: RootState, userId: string): boolean => {
  const userSales = state.sales[userId];
  
  if (!userSales) return true;
  if (userSales.isLoading) return false;
  if (!userSales.loadedAt) return true;
  
  return !isCached(userSales.loadedAt);
};

const shouldFetchSale = (state: RootState, id: string): boolean => {
  const allUsers = Object.values(state.sales);
  const saleState = allUsers.find(user => user.byId[id])?.byId[id];
  
  if (!saleState) return true;
  if (saleState.isLoading) return false;
  if (!saleState.loadedAt) return true;
  
  return !isCached(saleState.loadedAt);
};

const validateSaleComic = (sale: SaleForm): void => {
  if (!sale.comicBookTitle?.trim()) {
    throw new Error('Comic book title is required');
  }
  
  if (!sale.comicIssue?.trim()) {
    throw new Error('Comic issue is required');
  }
};

export const fetchSales = (): APIThunk => {
  const userId = getUserId();
  
  return apiCall({
    types: [
      REQ_SALE_COMICS_PENDING,
      REQ_SALE_COMICS_SUCCESS,
      REQ_SALE_COMICS_ERROR,
    ],
    callAPI: () => API.get(`/salelist/signups/${userId}`),
    shouldCallAPI: state => shouldFetchUserSales(state, userId),
    payload: { userId },
  });
};

export const fetchSale = (id: string): APIThunk => apiCall({
  types: [
    REQ_SALE_COMIC_PENDING,
    REQ_SALE_COMIC_SUCCESS,
    REQ_SALE_COMIC_ERROR,
  ],
  callAPI: () => API.get(`/salelist/${id}`),
  shouldCallAPI: state => shouldFetchSale(state, id),
  payload: { id },
});

export const createSale = (sale: SaleForm): APIThunk => {
  validateSaleComic(sale);
  
  const id = uuidv4();
  
  // ✅ Map userId to saleUsersId for the API
  const apiData = {
    id,
    comicBookTitle: sale.comicBookTitle,
    comicIssue: sale.comicIssue,
    comicBookVolume: sale.comicBookVolume,
    comicBookYear: sale.comicBookYear,
    comicBookPublisher: sale.comicBookPublisher,
    comicBookCover: sale.comicBookCover,
    type: sale.type,
    price: sale.price,
    comicCondition: sale.comicCondition,
    saleUsersId: sale.userId,  // ✅ Map userId → saleUsersId
  };
  
  console.log('📤 Creating sale with data:', apiData);
  
  return apiCall({
    types: [
      ADD_SALE_COMIC_PENDING,
      ADD_SALE_COMIC_SUCCESS,
      ADD_SALE_COMIC_ERROR,
    ],
    callAPI: () => API.post('/salelist/', apiData),  // ✅ Send mapped data
    payload: { 
      id,
      userId: sale.userId,
      sale: {
        id,
        comicBookTitle: sale.comicBookTitle,
        comicIssue: toNumberOrNull(sale.comicIssue),
        comicBookVolume: toNumberOrNull(sale.comicBookVolume),
        comicBookYear: toNumberOrNull(sale.comicBookYear),
        comicBookPublisher: sale.comicBookPublisher,
        comicBookCover: sale.comicBookCover || null,
        type: sale.type,
        price: sale.price || null,
        comicCondition: sale.comicCondition || null,
        saleUsersId: sale.userId,
      },
    },
  });
};

export const updateSale = (sale: SaleForm & { id: string }): APIThunk => {
  validateSaleComic(sale);
  
  const {
    id,
    comicBookTitle,
    comicIssue,
    comicBookVolume,
    comicBookYear,
    comicBookPublisher,
    comicBookCover,
    type,
    price,
    comicCondition,
    userId,  // ✅ Get userId
  } = sale;

  // ✅ Map userId to saleUsersId for the API
  const apiData = {
    comicBookTitle: comicBookTitle?.trim(),
    comicIssue: comicIssue?.trim(),
    comicBookVolume: comicBookVolume?.trim(),
    comicBookYear: comicBookYear?.trim(),
    comicBookPublisher: comicBookPublisher?.trim(),
    comicBookCover: comicBookCover?.trim(),
    type: type?.trim(),
    price: price?.trim(),
    comicCondition: comicCondition?.trim(),
    saleUsersId: userId,  // ✅ Map userId → saleUsersId
  };

  return apiCall({
    types: [
      UPDATE_SALE_COMIC_PENDING,
      UPDATE_SALE_COMIC_SUCCESS,
      UPDATE_SALE_COMIC_ERROR,
    ],
    callAPI: () => API.put(`/salelist/${id}`, apiData),  // ✅ Send mapped data
    payload: { id },
  });
};

export const deleteSale = (id: string): APIThunk => apiCall({
  types: [
    DELETE_SALE_COMIC_PENDING,
    DELETE_SALE_COMIC_SUCCESS,
    DELETE_SALE_COMIC_ERROR,
  ],
  callAPI: () => API.delete(`/salelist/${id}`, { params: { id } }),
  payload: { id },
});

export default fetchSales;