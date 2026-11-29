import {
  REQ_PASSWORDRESET_PENDING,
  REQ_PASSWORDRESET_SUCCESS,
  REQ_PASSWORDRESET_ERROR,
  UPDATE_PASSWORDRESET_PENDING,
  UPDATE_PASSWORDRESET_SUCCESS,
  UPDATE_PASSWORDRESET_ERROR,
} from '../actionTypes';
import { parseResetReply } from '../entities';
import { errorText } from '../helpers/errors';
import type { RequestStatus, StoreAction } from '../helpers/types';

/** Where checking a reset link (and then saving the new password) stands */
export interface PasswordResetsState extends RequestStatus {
  message: string | null;
  /** The account the checked link belongs to */
  username: string | null;
  email: string | null;
}

type Handler = (state: PasswordResetsState, action: StoreAction) => PasswordResetsState;

const initialState: PasswordResetsState = {
  message: null,
  username: null,
  email: null,
  loadedAt: 0,
  isLoading: false,
  error: null,
};

// Fetch/Update password reset - PENDING
const passwordResetPending = (state: PasswordResetsState): PasswordResetsState => ({
  ...state,
  isLoading: true,
  error: null,
});

// Fetch/Update password reset - SUCCESS (saving the password keeps the account from the check)
const passwordResetSuccess = (state: PasswordResetsState, action: StoreAction): PasswordResetsState => {
  const reply = parseResetReply(action.data);

  return {
    ...state,
    message: reply?.message ?? null,
    username: reply?.username ?? state.username,
    email: reply?.email ?? state.email,
    loadedAt: Date.now(),
    isLoading: false,
    error: null,
  };
};

// Fetch/Update password reset - ERROR
const passwordResetError = (state: PasswordResetsState, action: StoreAction): PasswordResetsState => ({
  ...state,
  isLoading: false,
  error: errorText(action.err, 'Password reset request failed'),
});

const handlers: Record<string, Handler> = {
  [REQ_PASSWORDRESET_PENDING]: passwordResetPending,
  [REQ_PASSWORDRESET_SUCCESS]: passwordResetSuccess,
  [REQ_PASSWORDRESET_ERROR]: passwordResetError,
  [UPDATE_PASSWORDRESET_PENDING]: passwordResetPending,
  [UPDATE_PASSWORDRESET_SUCCESS]: passwordResetSuccess,
  [UPDATE_PASSWORDRESET_ERROR]: passwordResetError,
};

/** Checking a reset link and setting the new password */
const reducer = (state: PasswordResetsState = initialState, action: StoreAction): PasswordResetsState => {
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