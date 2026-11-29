import {
  REQ_USERS_PENDING,
  REQ_USERS_SUCCESS,
  REQ_USERS_ERROR,
  REQ_USER_PENDING,
  REQ_USER_SUCCESS,
  REQ_USER_ERROR,
  ADD_USER_PENDING,
  ADD_USER_SUCCESS,
  ADD_USER_ERROR,
  UPDATE_USER_PENDING,
  UPDATE_USER_SUCCESS,
  UPDATE_USER_ERROR,
  DELETE_USER_PENDING,
  DELETE_USER_SUCCESS,
  DELETE_USER_ERROR,
} from '../actionTypes';

import { parseId, parseUser, parseUsers, User } from '../entities';
import { errorText } from '../helpers/errors';
import type { ActionError, RequestStatus, StoreAction } from '../helpers/types';

interface UserState extends RequestStatus {
  data: User;
}

/** Field errors stay as a list so the sign-up form can show each one by its field */
export interface UsersState {
  byId: Record<string, UserState>;
  allIds: string[];
  loadedAt: number;
  isLoading: boolean;
  error: ActionError | null;
  type: string;
}

type Handler = (state: UsersState, action: StoreAction) => UsersState;

const emptyUser = (id: string): User => ({
  id,
  firstname: '',
  lastname: '',
  username: '',
  email: '',
  type: '',
  profilePic: null,
});

const initialState: UsersState = {
  byId: {},
  allIds: [],
  loadedAt: 0,
  isLoading: false,
  error: null,
  type: '',
};

const createUserState = (data: User): UserState => ({
  data,
  isLoading: false,
  loadedAt: Date.now(),
  error: null,
});

const updateUserInState = (
  byId: Record<string, UserState>,
  id: string,
  updates: Partial<UserState>
): Record<string, UserState> => {
  const existingUser = byId[id];
  
  if (!existingUser) {
    return byId;
  }
  
  return {
    ...byId,
    [id]: {
      ...existingUser,
      ...updates,
    },
  };
};

// Fetch all users - PENDING
const signupsPending = (state: UsersState, action: StoreAction): UsersState => {
  
  return {
    ...state,
    isLoading: true,
    error: null,
  };
};

// Fetch all users - SUCCESS
const signupsSuccess = (state: UsersState, action: StoreAction): UsersState => {
  const users = parseUsers(action.data);
  const now = Date.now();

  const newById = {
    ...state.byId,
    ...Object.fromEntries(users.map(user => [user.id, createUserState(user)])),
  };

  const newAllIds = Array.from(new Set([
    ...state.allIds,
    ...users.map(user => user.id),
  ]));

  return {
    ...state,
    byId: newById,
    allIds: newAllIds,
    loadedAt: now,
    isLoading: false,
    error: null,
  };
};

// Fetch all users - ERROR
const signupsError = (state: UsersState, action: StoreAction): UsersState => {
  
  return {
    ...state,
    isLoading: false,
    error: action.err ?? 'Failed to fetch users',
  };
};

// Fetch/Create/Update single user - PENDING
const signupPending = (state: UsersState, action: StoreAction): UsersState => {
  const { id = '', signup } = action.payload || {};
  
  const existingUser = state.byId[id];
  const userData: User = existingUser?.data ?? { ...emptyUser(id), ...signup, id };

  return {
    ...state,
    isLoading: true,  // ✅ Set top-level loading
    error: null,      // ✅ Clear top-level error
    byId: {
      ...state.byId,
      [id]: {
        data: userData,
        isLoading: true,
        loadedAt: existingUser?.loadedAt || 0,
        error: null,
      },
    },
  };
};

// Fetch/Create single user - SUCCESS
const signupSuccess = (state: UsersState, action: StoreAction): UsersState => {
  // Creating an account replies with just the id the server gave it. What was sent is
  // stored under the id made for the request, so it moves to the server's id.
  const createdId = parseId(action.data);
  const sentId = action.payload?.id;
  const sent = sentId ? state.byId[sentId]?.data : undefined;
  const user = parseUser(action.data) ?? (createdId && sent ? { ...sent, id: createdId } : undefined);
  
  if (!user) return state;
  
  const { id } = user;
  const existingData = state.byId[id]?.data;
  const byId = { ...state.byId };
  if (sentId && sentId !== id) delete byId[sentId];

  const newAllIds = state.allIds.includes(id)
    ? state.allIds
    : [...state.allIds, id];

  return {
    ...state,
    byId: {
      ...byId,
      [id]: createUserState({ ...existingData, ...user }),
    },
    allIds: newAllIds,
  };
};

// Update single user - SUCCESS
const signupSuccessUpdate = (state: UsersState, action: StoreAction): UsersState => {
  const { id = '' } = action.payload || {};
  const updatedUser = parseUser(action.data);
  
  if (!updatedUser) return state;
  
  const existingData = state.byId[id]?.data;

  const newAllIds = state.allIds.includes(id)
    ? state.allIds
    : [...state.allIds, id];

  return {
    ...state,
    byId: {
      ...state.byId,
      [id]: createUserState({ ...existingData, ...updatedUser }),
    },
    allIds: newAllIds,
  };
};

// Delete single user - SUCCESS
const signupSuccessDelete = (state: UsersState, action: StoreAction): UsersState => {
  const { id = '' } = action.payload || {};
  
  const { [id]: _deleted, ...remainingById } = state.byId;
  const newAllIds = state.allIds.filter(userId => userId !== id);

  return {
    ...state,
    byId: remainingById,
    allIds: newAllIds,
  };
};

// Fetch/Create/Update/Delete single user - ERROR
const signupError = (state: UsersState, action: StoreAction): UsersState => {
  const { id = '' } = action.payload || {};

  // ✅ ALWAYS set the top-level error, even if user doesn't exist in byId
  const baseState = {
    ...state,
    isLoading: false,
    error: action.err ?? 'Unknown error',  // ✅ Set top-level error
  };

  // If the user exists in byId, also update their individual error
  if (state.byId[id]) {
    return {
      ...baseState,
      byId: updateUserInState(state.byId, id, {
        isLoading: false,
        error: errorText(action.err),
      }),
    };
  }

  return baseState;
};

const handlers: Record<string, Handler> = {
  [REQ_USERS_PENDING]: signupsPending,
  [REQ_USERS_SUCCESS]: signupsSuccess,
  [REQ_USERS_ERROR]: signupsError,
  [REQ_USER_PENDING]: signupPending,
  [REQ_USER_SUCCESS]: signupSuccess,
  [REQ_USER_ERROR]: signupError,
  [ADD_USER_PENDING]: signupPending,
  [ADD_USER_SUCCESS]: signupSuccess,
  [ADD_USER_ERROR]: signupError,
  [UPDATE_USER_PENDING]: signupPending,
  [UPDATE_USER_SUCCESS]: signupSuccessUpdate,
  [UPDATE_USER_ERROR]: signupError,
  [DELETE_USER_PENDING]: signupPending,
  [DELETE_USER_SUCCESS]: signupSuccessDelete,
  [DELETE_USER_ERROR]: signupError,
};

/** Accounts looked up or created through sign-up */
const reducer = (state: UsersState = initialState, action: StoreAction): UsersState => {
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