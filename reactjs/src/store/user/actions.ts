import API from '../../API';
import {
  REQ_USER_PROFILE_PENDING,
  REQ_USER_PROFILE_SUCCESS,
  REQ_USER_PROFILE_ERROR,
  REQ_USER_LOGOUT,
} from '../actionTypes';
import { STORE_CACHE_MS } from '../../constants/store';
import { apiCall, APIThunk } from '../helpers/apiCall';
import type { StoreAction } from '../helpers/types';
import type { RootState } from '../index';


const getUserId = (): string | null => {
  return localStorage.getItem('id');
};

const isCached = (loadedAt: number): boolean => {
  return loadedAt > 0 && Date.now() - loadedAt < STORE_CACHE_MS;
};

const shouldFetchUserProfile = (state: RootState, userId: string): boolean => {
  if (!userId) return false;
 
  const { isLoading, loadedAt } = state.userProfile;
 
  if (isLoading) return false;
  if (!loadedAt) return true;
 
  return !isCached(loadedAt);
};

const clearAuthData = (): void => {
  localStorage.removeItem('token');
  localStorage.removeItem('id');
  localStorage.removeItem('userData');
};

export const fetchUserProfile = (idUser?: string): APIThunk => dispatch => {
  const userId = idUser || getUserId();
 
  if (!userId) {
    console.warn('No user ID found in localStorage');
    dispatch({ type: 'USER_PROFILE_FETCH_SKIPPED' });
    return undefined;
  }

  return dispatch(apiCall({
    types: [
      REQ_USER_PROFILE_PENDING,
      REQ_USER_PROFILE_SUCCESS,
      REQ_USER_PROFILE_ERROR,
    ],
    callAPI: () => API.get(`/users/${userId}`),
    shouldCallAPI: (state: RootState) => shouldFetchUserProfile(state, userId),
    payload: { id: userId },
  }));
};

export const logout = (): StoreAction => {
  clearAuthData();
 
  return {
    type: REQ_USER_LOGOUT,
  };
};

export default fetchUserProfile;