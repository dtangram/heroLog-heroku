import {
  REQ_MESSAGINGS_PENDING,
  REQ_MESSAGINGS_SUCCESS,
  REQ_MESSAGINGS_ERROR,
  REQ_MESSAGING_PENDING,
  REQ_MESSAGING_SUCCESS,
  REQ_MESSAGING_ERROR,
  ADD_MESSAGING_PENDING,
  ADD_MESSAGING_SUCCESS,
  ADD_MESSAGING_ERROR,
  UPDATE_MESSAGING_PENDING,
  UPDATE_MESSAGING_SUCCESS,
  UPDATE_MESSAGING_ERROR,
  DELETE_MESSAGE_PENDING,
  DELETE_MESSAGE_SUCCESS,
  DELETE_MESSAGE_ERROR,
} from '../actionTypes';

import { Message, parseMessage, parseMessages } from '../entities';
import { errorText } from '../helpers/errors';
import type { RequestStatus, StoreAction } from '../helpers/types';

interface MessageState extends RequestStatus {
  data: Message;
}

interface MessagingsState extends RequestStatus {
  byId: Record<string, MessageState>;
  allIds: string[];
}

/** Each person's messages, by user id */
export interface State {
  [userId: string]: MessagingsState;
}

type Handler = (state: State, action: StoreAction) => State;

const initialUserState: MessagingsState = {
  byId: {},
  allIds: [],
  loadedAt: 0,
  isLoading: false,
  error: null,
};

const initialState: State = {};

const getUserState = (state: State, userId: string): MessagingsState =>
  state[userId] || initialUserState;

const findUserIdByMessageId = (state: State, id: string): string | null => {
  const userIds = Object.keys(state);
  
  for (const userId of userIds) {
    const userState = state[userId];
    if (userState?.byId?.[id]) {
      return userId;
    }
  }
  
  return null;
};

const createMessageState = (
  data: Message,
  isLoading = false
): MessageState => ({
  data,
  isLoading,
  loadedAt: Date.now(),
  error: null,
});

const updateMessageInState = (
  byId: Record<string, MessageState>,
  id: string,
  updates: Partial<MessageState>
): Record<string, MessageState> => {
  const existingMessage = byId[id];
  
  if (!existingMessage) {
    return byId;
  }
  
  return {
    ...byId,
    [id]: {
      ...existingMessage,
      ...updates,
    },
  };
};

// Fetch all messages for a user - PENDING
const messagingsPending = (state: State, action: StoreAction): State => {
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

// Fetch all messages for a user - SUCCESS
const messagingsSuccess = (state: State, action: StoreAction): State => {
  const { userId = '' } = action.payload || {};
  
  if (!userId) return state;
  
  const messages = parseMessages(action.data);
  const userState = getUserState(state, userId);
  const now = Date.now();

  const newById = {
    ...userState.byId,
    ...Object.fromEntries(messages.map(message => [message.id, createMessageState(message)])),
  };

  const newAllIds = Array.from(new Set([
    ...userState.allIds,
    ...messages.map(message => message.id),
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

// Fetch all messages for a user - ERROR
const messagingsError = (state: State, action: StoreAction): State => {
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

// Fetch/Create/Update single message - PENDING
const messagingPending = (state: State, action: StoreAction): State => {
  const { id = '', messaging, userId: owner } = action.payload || {};
  
  const userId = owner || findUserIdByMessageId(state, id);

  if (!userId) return state;

  const userState = getUserState(state, userId);
  const existingMessage = userState.byId[id];
  const messageData: Message = existingMessage?.data ?? {
    id,
    name: messaging?.name ?? null,
    email: messaging?.email ?? null,
    message: messaging?.message ?? null,
    messageUsersId: messaging?.messageUsersId ?? null,
    subject: messaging?.subject ?? null,
    userSent: messaging?.userSent ?? null,
  };

  return {
    ...state,
    [userId]: {
      ...userState,
      byId: {
        ...userState.byId,
        [id]: {
          data: messageData,
          isLoading: true,
          loadedAt: existingMessage?.loadedAt || 0,
          error: null,
        },
      },
    },
  };
};

// Fetch/Create single message - SUCCESS
const messagingSuccess = (state: State, action: StoreAction): State => {
  const { id = '' } = action.payload || {};
  const message = parseMessage(action.data);
  // A message is kept under the person whose list it was added to
  const userId = findUserIdByMessageId(state, id);
  
  if (!message || !userId) return state;
  
  const userState = getUserState(state, userId);
  const existingData = userState.byId[id]?.data;

  const newAllIds = userState.allIds.includes(id)
    ? userState.allIds
    : [...userState.allIds, id];

  return {
    ...state,
    [userId]: {
      ...userState,
      byId: {
        ...userState.byId,
        [id]: createMessageState({ ...existingData, ...message }),
      },
      allIds: newAllIds,
    },
  };
};

// Update single message - SUCCESS
const messagingSuccessUpdate = (state: State, action: StoreAction): State =>
  messagingSuccess(state, action);

// Delete single message - SUCCESS
const messagingSuccessDelete = (state: State, action: StoreAction): State => {
  const { id = '' } = action.payload || {};
  
  const userId = findUserIdByMessageId(state, id);
  
  if (!userId) return state;

  const userState = state[userId];
  const { [id]: _deleted, ...remainingById } = userState.byId;
  const newAllIds = userState.allIds.filter(messageId => messageId !== id);

  return {
    ...state,
    [userId]: {
      ...userState,
      byId: remainingById,
      allIds: newAllIds,
    },
  };
};

// Fetch/Create/Update/Delete single message - ERROR
const messagingError = (state: State, action: StoreAction): State => {
  const { id = '', userId: owner } = action.payload || {};
  
  const userId = owner || findUserIdByMessageId(state, id);
  
  if (!userId) return state;

  const userState = state[userId];
  
  if (!userState?.byId?.[id]) return state;

  return {
    ...state,
    [userId]: {
      ...userState,
      byId: updateMessageInState(userState.byId, id, {
        isLoading: false,
        error: errorText(action.err),
      }),
    },
  };
};

const handlers: Record<string, Handler> = {
  [REQ_MESSAGINGS_PENDING]: messagingsPending,
  [REQ_MESSAGINGS_SUCCESS]: messagingsSuccess,
  [REQ_MESSAGINGS_ERROR]: messagingsError,
  [REQ_MESSAGING_PENDING]: messagingPending,
  [REQ_MESSAGING_SUCCESS]: messagingSuccess,
  [REQ_MESSAGING_ERROR]: messagingError,
  [ADD_MESSAGING_PENDING]: messagingPending,
  [ADD_MESSAGING_SUCCESS]: messagingSuccess,
  [ADD_MESSAGING_ERROR]: messagingError,
  [UPDATE_MESSAGING_PENDING]: messagingPending,
  [UPDATE_MESSAGING_SUCCESS]: messagingSuccessUpdate,
  [UPDATE_MESSAGING_ERROR]: messagingError,
  [DELETE_MESSAGE_PENDING]: messagingPending,
  [DELETE_MESSAGE_SUCCESS]: messagingSuccessDelete,
  [DELETE_MESSAGE_ERROR]: messagingError,
};

/** Messages, by user */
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