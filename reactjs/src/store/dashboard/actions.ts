import API from '../../API';
import { getCurrentUserId } from '../../utils/anonymousUser';
import {
  REQ_PUBLISHERS_PENDING,
  REQ_PUBLISHERS_SUCCESS,
  REQ_PUBLISHERS_ERROR,
  REQ_PUBLISHER_PENDING,
  REQ_PUBLISHER_SUCCESS,
  REQ_PUBLISHER_ERROR,
  ADD_PUBLISHER_PENDING,
  ADD_PUBLISHER_SUCCESS,
  ADD_PUBLISHER_ERROR,
  UPDATE_PUBLISHER_PENDING,
  UPDATE_PUBLISHER_SUCCESS,
  UPDATE_PUBLISHER_ERROR,
  DELETE_PUBLISHER_PENDING,
  DELETE_PUBLISHER_SUCCESS,
  DELETE_PUBLISHER_ERROR,
} from '../actionTypes';
import { STORE_CACHE_MS } from '../../constants/store';
import type { Publisher } from '../entities';
import { apiCall, APIThunk } from '../helpers/apiCall';
import type { RootState } from '../index';


export type { Publisher } from '../entities';

const isCached = (loadedAt: number): boolean => {
  return loadedAt > 0 && Date.now() - loadedAt < STORE_CACHE_MS;
};

const shouldFetchPublisher = (state: RootState, id: string): boolean => {
  const publisherState = state.publishers.byId[id];
  
  if (!publisherState) return true;
  if (publisherState.isLoading) return false;
  if (!publisherState.loadedAt) return true;
  
  return !isCached(publisherState.loadedAt);
};

const validatePublisher = (publisher: Pick<Publisher, 'publisherName'>): void => {
  if (!publisher.publisherName?.trim()) {
    throw new Error('Publisher name is required');
  }
};

export const fetchPublishers = (idUser?: string): APIThunk => {
  const userId = idUser || getCurrentUserId();
  
  return apiCall({
    types: [
      REQ_PUBLISHERS_PENDING,
      REQ_PUBLISHERS_SUCCESS,
      REQ_PUBLISHERS_ERROR,
    ],
    callAPI: () => API.get(`/collectpub?userId=${userId}`),
    payload: { userId },
  });
};

export const fetchPublisher = (id: string): APIThunk => apiCall({
  types: [
    REQ_PUBLISHER_PENDING,
    REQ_PUBLISHER_SUCCESS,
    REQ_PUBLISHER_ERROR,
  ],
  callAPI: () => API.get(`/collectpub/${id}`),
  shouldCallAPI: (state: RootState) => shouldFetchPublisher(state, id),
  payload: { id },
});

export const createPublisher = (publisher: Pick<Publisher, 'publisherName'>): APIThunk => {
  validatePublisher(publisher);

  const userId = getCurrentUserId();
  
  return apiCall({
    types: [
      ADD_PUBLISHER_PENDING,
      ADD_PUBLISHER_SUCCESS,
      ADD_PUBLISHER_ERROR,
    ],
    callAPI: () => API.post('/collectpub/create', {
      publisherName: publisher.publisherName.trim(),
      collectpubUsersId: userId
    }),
    payload: { 
      publisher: { 
        publisherName: publisher.publisherName 
      },
    },
  });
};

export const updatePublisher = (publisher: Pick<Publisher, 'id' | 'publisherName'>): APIThunk => {
  validatePublisher(publisher);
  
  const { id, publisherName } = publisher;

  return apiCall({
    types: [
      UPDATE_PUBLISHER_PENDING,
      UPDATE_PUBLISHER_SUCCESS,
      UPDATE_PUBLISHER_ERROR,
    ],
    callAPI: () => API.put(`/collectpub/${id}`, {
      publisherName: publisherName?.trim(),
    }),
    payload: { id },
  });
};

export const deletePublisher = (id: string): APIThunk => apiCall({
  types: [
    DELETE_PUBLISHER_PENDING,
    DELETE_PUBLISHER_SUCCESS,
    DELETE_PUBLISHER_ERROR,
  ],
  callAPI: () => API.delete(`/collectpub/${id}`, { params: { id } }),
  payload: { id },
});

export default fetchPublishers;