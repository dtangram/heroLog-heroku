import API, { ApiReply } from '../../API';
import type { JsonValue } from '../../types/json';
import {
  REQ_EMAILPASSWORDRESET_PENDING,
  REQ_EMAILPASSWORDRESET_SUCCESS,
  REQ_EMAILPASSWORDRESET_ERROR,
} from '../actionTypes';
import { apiCall, APIThunk } from '../helpers/apiCall';

interface EmailPasswordReset {
  email: string;
}

/** These replies carry their message at the top, so the whole reply is kept */
const wholeReply = (reply: ApiReply): JsonValue => reply;

const isValidEmail = (email: string): boolean => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

export const emailPasswordResetUser = ({ email }: EmailPasswordReset): APIThunk => {
  const trimmedEmail = email.trim().toLowerCase();
  
  if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
    throw new Error('Invalid email address');
  }

  return apiCall({
    types: [
      REQ_EMAILPASSWORDRESET_PENDING,
      REQ_EMAILPASSWORDRESET_SUCCESS,
      REQ_EMAILPASSWORDRESET_ERROR,
    ],
    callAPI: () => API.post('/emailpasswordreset', { email: trimmedEmail }),
    transformResponse: wholeReply,
    payload: { email: trimmedEmail },
  });
};

export default emailPasswordResetUser;