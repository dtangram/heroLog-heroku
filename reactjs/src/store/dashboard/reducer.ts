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

import { parsePublisher, parsePublishers, Publisher } from '../entities';
import { errorText } from '../helpers/errors';
import type { RequestStatus, StoreAction } from '../helpers/types';

interface PublisherState extends RequestStatus {
  data: Publisher;
}

export interface PublishersState extends RequestStatus {
  byId: Record<string, PublisherState>;
  allIds: string[];
}

type Handler = (state: PublishersState, action: StoreAction) => PublishersState;

const initialState: PublishersState = {
  byId: {},
  allIds: [],
  loadedAt: 0,
  isLoading: false,
  error: null,
};

const createPublisherState = (
  data: Publisher,
  isLoading = false
): PublisherState => ({
  data,
  isLoading,
  loadedAt: Date.now(),
  error: null,
});

const updatePublisherInState = (
  byId: Record<string, PublisherState>,
  id: string,
  updates: Partial<PublisherState>
): Record<string, PublisherState> => {
  const existingPublisher = byId[id];
  
  if (!existingPublisher) {
    return byId;
  }
  
  return {
    ...byId,
    [id]: {
      ...existingPublisher,
      ...updates,
    },
  };
};

// Fetch all publishers - PENDING
const publishersPending = (state: PublishersState, action: StoreAction): PublishersState => {
  
  return {
    ...state,
    isLoading: true,
    error: null,
  };
};

// Fetch all publishers - SUCCESS
const publishersSuccess = (state: PublishersState, action: StoreAction): PublishersState => {
  const publishers = parsePublishers(action.data);
  const now = Date.now();

  // The server's list is the whole collection, so it replaces what's here.
  // Merging kept publishers that had been deleted.
  const newById = Object.fromEntries(publishers.map(publisher => [publisher.id, createPublisherState(publisher)]));

  const newAllIds = publishers.map(publisher => publisher.id);

  return {
    ...state,
    byId: newById,
    allIds: newAllIds,
    loadedAt: now,
    isLoading: false,
    error: null,
  };
};

// Fetch all publishers - ERROR
const publishersError = (state: PublishersState, action: StoreAction): PublishersState => {
  
  return {
    ...state,
    isLoading: false,
    error: errorText(action.err),
  };
};

// Fetch/Create/Update single publisher - PENDING
const publisherPending = (state: PublishersState, action: StoreAction): PublishersState => {
  const { id = '', publisher } = action.payload || {};
  
  const existingPublisher = state.byId[id];
  const publisherData: Publisher = existingPublisher?.data ?? {
    id,
    publisherName: publisher?.publisherName ?? '',
    collectpubUsersId: publisher?.collectpubUsersId ?? null,
  };

  return {
    ...state,
    byId: {
      ...state.byId,
      [id]: {
        data: publisherData,
        isLoading: true,
        loadedAt: existingPublisher?.loadedAt || 0,
        error: null,
      },
    },
  };
};

// Fetch/Create single publisher - SUCCESS
const publisherSuccess = (state: PublishersState, action: StoreAction): PublishersState => {
  const publisher = parsePublisher(action.data);
  
  if (!publisher) return state;
  
  // ✅ FIX: Use the ID from the publisher data, not from payload
  const publisherId = publisher.id;
  const existingData = state.byId[publisherId]?.data;

  const newAllIds = state.allIds.includes(publisherId)
    ? state.allIds
    : [...state.allIds, publisherId];

  return {
    ...state,
    byId: {
      ...state.byId,
      [publisherId]: createPublisherState({ ...existingData, ...publisher }),
    },
    allIds: newAllIds,
  };
};

// Update single publisher - SUCCESS
const publisherSuccessUpdate = (state: PublishersState, action: StoreAction): PublishersState =>
  publisherSuccess(state, action);

// Delete single publisher - SUCCESS
const publisherSuccessDelete = (state: PublishersState, action: StoreAction): PublishersState => {
  const { id = '' } = action.payload || {};
  
  const { [id]: _deleted, ...remainingById } = state.byId;
  const newAllIds = state.allIds.filter(publisherId => publisherId !== id);

  return {
    ...state,
    byId: remainingById,
    allIds: newAllIds,
  };
};

// Fetch/Create/Update/Delete single publisher - ERROR
const publisherError = (state: PublishersState, action: StoreAction): PublishersState => {
  const { id = '' } = action.payload || {};
  
  if (!state.byId[id]) return state;

  return {
    ...state,
    byId: updatePublisherInState(state.byId, id, {
      isLoading: false,
      error: errorText(action.err),
    }),
  };
};

const handlers: Record<string, Handler> = {
  [REQ_PUBLISHERS_PENDING]: publishersPending,
  [REQ_PUBLISHERS_SUCCESS]: publishersSuccess,
  [REQ_PUBLISHERS_ERROR]: publishersError,
  [REQ_PUBLISHER_PENDING]: publisherPending,
  [REQ_PUBLISHER_SUCCESS]: publisherSuccess,
  [REQ_PUBLISHER_ERROR]: publisherError,
  [ADD_PUBLISHER_PENDING]: publisherPending,
  [ADD_PUBLISHER_SUCCESS]: publisherSuccess,
  [ADD_PUBLISHER_ERROR]: publisherError,
  [UPDATE_PUBLISHER_PENDING]: publisherPending,
  [UPDATE_PUBLISHER_SUCCESS]: publisherSuccessUpdate,
  [UPDATE_PUBLISHER_ERROR]: publisherError,
  [DELETE_PUBLISHER_PENDING]: publisherPending,
  [DELETE_PUBLISHER_SUCCESS]: publisherSuccessDelete,
  [DELETE_PUBLISHER_ERROR]: publisherError,
};

/** Publishers: the whole collection's list, and each publisher by id */
const reducer = (state: PublishersState = initialState, action: StoreAction): PublishersState => {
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