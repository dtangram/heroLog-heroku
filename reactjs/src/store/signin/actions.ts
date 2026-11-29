import API, { ApiReply } from '../../API';
import { claimGuestCollection } from '../../utils/session';
import {
  REQ_LOGIN_PENDING,
  REQ_LOGIN_SUCCESS,
  REQ_LOGIN_ERROR,
} from '../actionTypes';
import { parseLogin } from '../entities';
import { apiCall, APIThunk } from '../helpers/apiCall';


interface SignInCredentials {
  username: string;
  password: string;
}

const isValidUsername = (username: string): boolean => {
  const trimmed = username?.trim();
  return Boolean(trimmed && trimmed.length >= 3);
};

const isValidPassword = (password: string): boolean => {
  return Boolean(password && password.length >= 6);
};

/** Keeps the token and id from a login reply (they're under data); returns false when it isn't a login */
const storeAuthData = (reply: ApiReply): boolean => {
  const login = parseLogin(reply.data);
  if (!login) return false;

  localStorage.setItem('token', login.token);
  localStorage.setItem('id', login.id);
  return true;
};

export const loginUser = (signin: SignInCredentials): APIThunk => {
  const { username, password } = signin;
  
  // Validation
  if (!isValidUsername(username)) {
    throw new Error('Username must be at least 3 characters long');
  }
  
  if (!isValidPassword(password)) {
    throw new Error('Password must be at least 6 characters long');
  }
  
  const trimmedUsername = username.trim();
  
  return apiCall({
    types: [
      REQ_LOGIN_PENDING,
      REQ_LOGIN_SUCCESS,
      REQ_LOGIN_ERROR,
    ],
    callAPI: async () => {
      try {
        const response = await API.post('/auth/login', {
          username: trimmedUsername,
          password,
        });
        
        if (storeAuthData(response)) {
          // Anything built as a guest in this browser now belongs to the account
          await claimGuestCollection();
        }
        
        return response;
      } catch (error) {
        localStorage.removeItem('token');
        localStorage.removeItem('id');
        localStorage.removeItem('userData');
        throw error;
      }
    },
    payload: { signin: { username: trimmedUsername } },
  });
};

export const logoutUser = (): void => {
  localStorage.removeItem('token');
  localStorage.removeItem('id');
  localStorage.removeItem('userData');
};

export default loginUser;