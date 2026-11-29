import {
  REQ_EMAILPASSWORDRESET_PENDING,
  REQ_EMAILPASSWORDRESET_SUCCESS,
  REQ_EMAILPASSWORDRESET_ERROR,
} from '../actionTypes';
import { parseResetReply } from '../entities';
import { errorText } from '../helpers/errors';
import type { RequestStatus, StoreAction } from '../helpers/types';

/** Where a "send me a reset link" request stands, and what the API said */
export interface EmailPasswordResetState extends RequestStatus {
  message: string | null;
}

type Handler = (state: EmailPasswordResetState, action: StoreAction) => EmailPasswordResetState;

const initialState: EmailPasswordResetState = {
  message: null,
  loadedAt: 0,
  isLoading: false,
  error: null,
};

// Email password reset - PENDING
const emailPasswordResetPending = (state: EmailPasswordResetState): EmailPasswordResetState => ({
  ...state,
  isLoading: true,
  error: null,
});

// Email password reset - SUCCESS
const emailPasswordResetSuccess = (state: EmailPasswordResetState, action: StoreAction): EmailPasswordResetState => ({
  ...state,
  message: parseResetReply(action.data)?.message ?? null,
  loadedAt: Date.now(),
  isLoading: false,
  error: null,
});

// Email password reset - ERROR
const emailPasswordResetError = (state: EmailPasswordResetState, action: StoreAction): EmailPasswordResetState => ({
  ...state,
  isLoading: false,
  error: errorText(action.err, 'Password reset request failed'),
});

const handlers: Record<string, Handler> = {
  [REQ_EMAILPASSWORDRESET_PENDING]: emailPasswordResetPending,
  [REQ_EMAILPASSWORDRESET_SUCCESS]: emailPasswordResetSuccess,
  [REQ_EMAILPASSWORDRESET_ERROR]: emailPasswordResetError,
};

/** Requests for a password reset email */
const reducer = (state: EmailPasswordResetState = initialState, action: StoreAction): EmailPasswordResetState => {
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