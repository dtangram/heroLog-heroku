import API, { ApiReply } from '../../API';
import type { JsonValue } from '../../types/json';
import {
  REQ_PASSWORDRESET_PENDING,
  REQ_PASSWORDRESET_SUCCESS,
  REQ_PASSWORDRESET_ERROR,
  UPDATE_PASSWORDRESET_PENDING,
  UPDATE_PASSWORDRESET_SUCCESS,
  UPDATE_PASSWORDRESET_ERROR,
} from '../actionTypes';
import { apiCall, APIThunk } from '../helpers/apiCall';

/** These replies carry their message at the top, so the whole reply is kept */
const wholeReply = (reply: ApiReply): JsonValue => reply;

const isValidToken = (token: string): boolean => {
  // Token should be a non-empty string with reasonable length
  const trimmedToken = token?.trim();
  return Boolean(trimmedToken && trimmedToken.length >= 10);
};

const isValidPassword = (password: string): boolean => {
  // Password should be at least 8 characters
  return password?.length >= 8;
};

export const passwordResetUser = (token: string): APIThunk => {
  const trimmedToken = token?.trim();
 
  if (!trimmedToken || !isValidToken(trimmedToken)) {
    throw new Error('Invalid password reset token');
  }

  return apiCall({
    types: [
      REQ_PASSWORDRESET_PENDING,
      REQ_PASSWORDRESET_SUCCESS,
      REQ_PASSWORDRESET_ERROR,
    ],
    callAPI: () => API.get(`/passwordreset/${trimmedToken}`),
    transformResponse: wholeReply,
    payload: { token: trimmedToken },
  });
};

export const updatePasswordResetUser = (
  token: string,
  newPassword?: string
): APIThunk => {
  const trimmedToken = token?.trim();
 
  if (!trimmedToken || !isValidToken(trimmedToken)) {
    throw new Error('Invalid password reset token');
  }

  if (newPassword && !isValidPassword(newPassword)) {
    throw new Error('Password must be at least 8 characters long');
  }

  return apiCall({
    types: [
      UPDATE_PASSWORDRESET_PENDING,
      UPDATE_PASSWORDRESET_SUCCESS,
      UPDATE_PASSWORDRESET_ERROR,
    ],
    callAPI: () => API.put(`/passwordreset/${trimmedToken}`, {
      ...(newPassword && { newPassword }),
    }),
    transformResponse: wholeReply,
    // The new password is sent to the API but never kept in the store
    payload: { token: trimmedToken },
  });
};

export default passwordResetUser;