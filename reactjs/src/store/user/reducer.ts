import {
  REQ_USER_PROFILE_PENDING,
  REQ_USER_PROFILE_SUCCESS,
  REQ_USER_PROFILE_ERROR,
  REQ_USER_LOGOUT,
} from '../actionTypes';
import { parseUser, User } from '../entities';
import { errorText } from '../helpers/errors';
import type { StoreAction } from '../helpers/types';

export interface UserState {
  data: User | null;
  isLoading: boolean;
  error: string | null;
  loadedAt: number;
}

type Handler = (state: UserState, action: StoreAction) => UserState;

const INITIAL_STATE: UserState = {
  data: null,
  isLoading: false,
  error: null,
  loadedAt: 0,
};

const createLoadingState = (state: UserState): UserState => ({
  ...state,
  isLoading: true,
  error: null,
});

const createSuccessState = (state: UserState, data: User): UserState => ({
  ...state,
  data,
  isLoading: false,
  error: null,
  loadedAt: Date.now(),
});

const createErrorState = (state: UserState, errorMessage: string): UserState => ({
  ...state,
  isLoading: false,
  error: errorMessage,
});

const isValidUserProfile = (data: User | null): data is User => {
  if (!data) return false;
  
  return Boolean(
    data.id &&
    data.firstname &&
    data.lastname &&
    data.username &&
    data.email &&
    data.type
  );
};

const handleUserProfilePending = (state: UserState): UserState => createLoadingState(state);

const handleUserProfileSuccess = (state: UserState, action: StoreAction): UserState => {
  const user = parseUser(action.data);

  if (!isValidUserProfile(user)) {
    return createErrorState(state, 'Invalid user profile data received');
  }

  return createSuccessState(state, user);
};

const handleUserProfileError = (state: UserState, action: StoreAction): UserState =>
  createErrorState(state, errorText(action.err, 'Failed to load user profile'));

const handleUserLogout = (): UserState => {
  // Defensive: Always return fresh initial state on logout
  return { ...INITIAL_STATE };
};

const handlers: Record<string, Handler> = {
  [REQ_USER_PROFILE_PENDING]: handleUserProfilePending,
  [REQ_USER_PROFILE_SUCCESS]: handleUserProfileSuccess,
  [REQ_USER_PROFILE_ERROR]: handleUserProfileError,
  [REQ_USER_LOGOUT]: handleUserLogout,
};

/** The signed-in person's profile */
const reducer = (state: UserState = INITIAL_STATE, action: StoreAction): UserState => {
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