import axios, { AxiosInstance, AxiosRequestConfig, InternalAxiosRequestConfig, AxiosResponse, AxiosError } from 'axios';
import { JsonObject, jsonObjectSchema } from './types/json';
import { z } from 'zod';
import { ANONYMOUS_ID_KEY, GUEST_TOKEN_KEY } from './constants/storage';

/**
 * Where the server is, based on environment
 */
const getServerURL = (): string => {
  // Check for explicit environment variable first
  if (process.env.REACT_APP_API_URL) {
    return process.env.REACT_APP_API_URL;
  }

  // Determine based on NODE_ENV and hostname
  const { hostname } = window.location;
  const nodeEnv = process.env.NODE_ENV;

  // Production environment
  if (nodeEnv === 'production') {
    // Check if we're on production domain
    if (hostname.includes(`${process.env.REACT_APP_API_URL}`)) {
      return `${process.env.REACT_APP_API_URL}`;
    }
    // Default to staging for other production builds
    return `${process.env.REACT_APP_API_URL}`;
  }

  // Development environment (default to localhost)
  return 'http://localhost:4000';
};

/**
 * Where the API is: every API route is under /api on the server, so no page
 * in the app (/wishlist/:userId, …) can share an address with it. Calls are
 * written without the prefix, e.g. API.get('/wishlist/…').
 */
export const API_URL = `${getServerURL().replace(/\/+$/, '')}/api`;

/**
 * Axios instance with custom configuration. The rest of the app uses API
 * (below), which hands back each reply's JSON body.
 */
const http: AxiosInstance = axios.create({
  baseURL: API_URL,
  timeout: 15000, // 15 second timeout
  headers: {
    'Content-Type': 'application/json',
  },
});

// ============================================================================
// SESSIONS: every request says who's asking
// ============================================================================


let guestSessionRequest: Promise<string | null> | null = null;

/**
 * A guest (no account) gets a token for their anonymous ID the first time
 * they need one, so the API can keep their collection private without
 * making them sign up. A guest from before sessions existed keeps their
 * collection: we send the anonymous ID their browser already has.
 * Several requests at once share one session request.
 */
/** What /auth/guest replies with: the guest's id and session token */
const guestReplySchema = z.object({
  data: z.object({ id: z.string().min(1), token: z.string().min(1) }),
});

export const ensureGuestSession = (): Promise<string | null> => {
  const existing = localStorage.getItem(GUEST_TOKEN_KEY);
  if (existing) return Promise.resolve(existing);

  if (!guestSessionRequest) {
    guestSessionRequest = axios
      .post(`${http.defaults.baseURL ?? ''}/auth/guest`, {
        anonymousId: localStorage.getItem(ANONYMOUS_ID_KEY),
      })
      .then(response => {
        const reply = guestReplySchema.safeParse(response.data);
        if (!reply.success) return null;
        const { id, token } = reply.data.data;
        localStorage.setItem(ANONYMOUS_ID_KEY, id);
        localStorage.setItem(GUEST_TOKEN_KEY, token);
        return token;
      })
      .catch(error => {
        console.error('Could not start a guest session:', error);
        return null;
      })
      .finally(() => {
        guestSessionRequest = null;
      });
  }

  return guestSessionRequest;
};

/** The signed-in token, or a guest token (starting a guest session if needed). */
export const getSessionToken = async (): Promise<string | null> =>
  localStorage.getItem('token') || ensureGuestSession();

/** Headers for requests that don't go through API (Search uses axios directly). */
export const sessionHeaders = async (): Promise<Record<string, string>> => {
  const token = await getSessionToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const isAuthCall = (url = '') => /^\/?auth\//.test(url.replace(http.defaults.baseURL ?? '', ''));

/**
 * Response interceptor
 * Handles errors (successful replies are read by API, below)
 */
http.interceptors.response.use(
  (response: AxiosResponse): AxiosResponse => response,
  (error: AxiosError) => {
    // A signed-in session that expired: sign out here too, then sign in again
    if (
      error.response?.status === 401 &&
      localStorage.getItem('token') &&
      !isAuthCall(error.config?.url) &&
      window.location.pathname !== '/signin'
    ) {
      localStorage.removeItem('token');
      localStorage.removeItem('id');
      localStorage.removeItem('userData');
      window.location.assign('/signin');
    }

    // Log error details in development
    if (process.env.NODE_ENV === 'development') {
      console.error('API Error:', {
        message: error.message,
        status: error.response?.status,
        data: error.response?.data,
        url: error.config?.url,
      });
    }

    // Return error for handling in components
    return Promise.reject(error);
  }
);

/**
 * Request interceptor
 * Adds authentication token to requests if available
 */
http.interceptors.request.use(
  async (config: InternalAxiosRequestConfig): Promise<InternalAxiosRequestConfig> => {
    // Signed in: the account's token. Otherwise a guest token, except for
    // /auth/ calls (signing in, starting a guest session) which don't need one.
    const token = localStorage.getItem('token') || (isAuthCall(config.url) ? null : await ensureGuestSession());

    // If there is no token, return config as-is
    if (!token) {
      return config;
    }

    // If there is a token, add it to the headers
    if (config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
      config.headers.token = token; // Keep this if your backend expects 'token' header
    }

    return config;
  },
  (error: AxiosError) => {
    return Promise.reject(error);
  }
);

// Log the current API base URL in development
if (process.env.NODE_ENV === 'development') {
  console.log('API Base URL:', http.defaults.baseURL);
}

// ============================================================================
// THE API CLIENT
// ============================================================================

/** A reply's JSON body, e.g. { success: true, data: [...] } */
export type ApiReply = JsonObject;

/**
 * The reply's body, checked to be a JSON object. A reply with no body (or
 * not an object) reads as {}, as before.
 */
const readReply = (response: AxiosResponse): ApiReply => {
  const body = jsonObjectSchema.safeParse(response.data);
  return body.success ? body.data : {};
};

/** Calls to the Hero-Log API. Each resolves to the reply's JSON body. */
const API = {
  get: (url: string, config?: AxiosRequestConfig): Promise<ApiReply> => http.get(url, config).then(readReply),
  post: (url: string, body?: object, config?: AxiosRequestConfig): Promise<ApiReply> =>
    http.post(url, body, config).then(readReply),
  put: (url: string, body?: object, config?: AxiosRequestConfig): Promise<ApiReply> =>
    http.put(url, body, config).then(readReply),
  delete: (url: string, config?: AxiosRequestConfig): Promise<ApiReply> => http.delete(url, config).then(readReply),
  defaults: http.defaults,
};

export default API;