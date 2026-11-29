import API from '../../API';
import {
  REQ_SALE_ALL_COMICS_PENDING,
  REQ_SALE_ALL_COMICS_SUCCESS,
  REQ_SALE_ALL_COMICS_ERROR,
} from '../actionTypes';
import { apiCall, APIThunk } from '../helpers/apiCall';
import type { RootState } from '../index';

export type { SaleComic } from '../entities';



const getUserId = (): string => {
  const userId = localStorage.getItem('id');
  return userId || '';
};


/**
 * The Home page reloads the sale list every time it opens, so comics added,
 * edited or deleted on the Sales page (or by other sellers) show up straight
 * away. It only skips a request that's already in progress.
 */
const shouldFetchAllSales = (state: RootState): boolean => !state.salesALL.isLoading;

export const fetchAllSales = (): APIThunk => {
  const userId = getUserId();
  
  return apiCall({
    types: [
      REQ_SALE_ALL_COMICS_PENDING,
      REQ_SALE_ALL_COMICS_SUCCESS,
      REQ_SALE_ALL_COMICS_ERROR,
    ],
    callAPI: () => API.get('/salelistALL/'),
    shouldCallAPI: shouldFetchAllSales,
    payload: { userId },
  });
};

export default fetchAllSales;