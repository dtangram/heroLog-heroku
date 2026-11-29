import {
  REQ_LOGIN_PENDING,
  REQ_LOGIN_SUCCESS,
  REQ_LOGIN_ERROR,
} from '../actionTypes';

import { Login, parseLogin } from '../entities';
import { errorText } from '../helpers/errors';
import type { RequestStatus, StoreAction } from '../helpers/types';

interface UserState extends RequestStatus {
  data: Login;
}

export interface SignInsState extends RequestStatus {
  id: string | null;
  byId: Record<string, UserState>;
  allIds: string[];
}

type Handler = (state: SignInsState, action: StoreAction) => SignInsState;

const initialState: SignInsState = {
  id: null,
  byId: {},
  allIds: [],
  loadedAt: 0,
  isLoading: false,
  error: null,
};

const createUserState = (data: Login): UserState => ({
  data,
  isLoading: false,
  loadedAt: Date.now(),
  error: null,
});

// Login/Fetch user - PENDING
const signInPending = (state: SignInsState): SignInsState => {
  
  return {
    ...state,
    isLoading: true,
    error: null,
  };
};

// Login/Fetch user - SUCCESS
const signInSuccess = (state: SignInsState, action: StoreAction): SignInsState => {
  
  const login = parseLogin(action.data);
  if (!login) return state;
  
  const { id } = login;
  const now = Date.now();
  
  const newAllIds = state.allIds.includes(id)
    ? state.allIds
    : [...state.allIds, id];

  return {
    ...state,
    id,
    byId: {
      ...state.byId,
      [id]: createUserState(login),
    },
    allIds: newAllIds,
    loadedAt: now,
    isLoading: false,
    error: null,
  };
};

// Login/Fetch user - ERROR
const signInError = (state: SignInsState, action: StoreAction): SignInsState => {
  
  return {
    ...state,
    isLoading: false,
    error: errorText(action.err, 'Login failed'),
  };
};

const handlers: Record<string, Handler> = {
  [REQ_LOGIN_PENDING]: signInPending,
  [REQ_LOGIN_SUCCESS]: signInSuccess,
  [REQ_LOGIN_ERROR]: signInError,
};

/** The signed-in account's login (token and id) */
const reducer = (state: SignInsState = initialState, action: StoreAction): SignInsState => {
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