import axios from 'axios';
import { z } from 'zod';
import type { ThunkAction } from 'redux-thunk';
import type { ApiReply } from '../../API';
import type { JsonValue } from '../../types/json';
import type { RootState } from '../index';
import type { ActionError, ActionPayload, FieldError, StoreAction } from './types';

/** Sent by the API with a 409 when the user already has this publisher, title or issue. */
export interface DuplicateMatch {
  kind: 'publisher' | 'title' | 'issue';
  id: string;
  name: string;
  /** Issues only: the user may confirm and save a second copy */
  canSaveAnyway: boolean;
}

/**
 * What dispatching an API action resolves to, so a form can wait for the save
 * to finish before saying it worked. It always resolves (never rejects).
 */
export type APICallResult =
  | { ok: true; data: JsonValue }
  | { ok: false; error: string; status?: number; duplicate?: DuplicateMatch };

/** What a form's save resolves to: the store's result, or nothing when the save was skipped */
export type SaveOutcome = Promise<APICallResult | undefined> | undefined;

/** One request, and the three actions that report it */
export interface APICallSpec {
  /** [REQUEST, SUCCESS, FAILURE] */
  types: [string, string, string];
  callAPI: () => Promise<ApiReply>;
  /** Skip the request (e.g. the data is already loaded and fresh) */
  shouldCallAPI?: (state: RootState) => boolean;
  payload?: ActionPayload;
  /** Which part of the reply to store; the reply's `data` by default */
  transformResponse?: (reply: ApiReply) => JsonValue;
}

/**
 * A store action that calls the API. Dispatching it returns the result, or
 * undefined when the request was skipped.
 */
export type APIThunk = ThunkAction<Promise<APICallResult> | undefined, RootState, undefined, StoreAction>;

const fieldErrorSchema = z.object({ field: z.string(), message: z.string() });

const duplicateSchema = z.object({
  kind: z.enum(['publisher', 'title', 'issue']),
  id: z.string(),
  name: z.string(),
  canSaveAnyway: z.boolean(),
});

/** What an API error reply can say */
const errorReplySchema = z.object({
  error: z.string().optional(),
  errors: z.union([z.array(fieldErrorSchema), z.array(z.string())]).optional(),
  message: z.string().optional(),
  duplicate: duplicateSchema.optional(),
});

const isFieldErrors = (errors: FieldError[] | string[]): errors is FieldError[] =>
  errors.length > 0 && typeof errors[0] === 'object';

/** The error to keep in the store: the API's field errors, or one message */
const errorFrom = (error: Error): { err: ActionError; status?: number; duplicate?: DuplicateMatch } => {
  if (axios.isAxiosError(error) && error.response) {
    const reply = errorReplySchema.safeParse(error.response.data);
    const status = error.response.status;
    if (reply.success) {
      const { errors, message, duplicate } = reply.data;
      const text = reply.data.error;
      if (errors && isFieldErrors(errors)) return { err: errors, status, duplicate };
      if (errors) return { err: errors.join(', '), status, duplicate };
      if (text) return { err: text, status, duplicate };
      if (message) return { err: message, status, duplicate };
    }
    return { err: error.message, status };
  }
  return { err: error.message };
};

/** The `error` an API reply gave for a failed request made outside the store, or the fallback */
export const apiErrorText = (error: Error, fallback: string): string => {
  if (axios.isAxiosError(error) && error.response) {
    const reply = errorReplySchema.safeParse(error.response.data);
    if (reply.success && reply.data.error) return reply.data.error;
  }
  return fallback;
};

/** Turn an error (a message or a list of field errors) into one message */
const toErrorMessage = (err: ActionError): string =>
  Array.isArray(err) ? err.map(item => item.message).join(', ') : err || 'Something went wrong';

/** The reply's data, or [] when it has none */
const replyData = (reply: ApiReply): JsonValue => reply.data ?? [];

/**
 * Calls the API: reports the request, then its success (with the reply's data)
 * or failure, and resolves to the result.
 */
export const apiCall = ({
  types,
  callAPI,
  shouldCallAPI = () => true,
  payload,
  transformResponse = replyData,
}: APICallSpec): APIThunk => (dispatch, getState) => {
  try {
    if (!shouldCallAPI(getState())) return undefined;
  } catch (error) {
    console.error('Error in shouldCallAPI:', error);
    return undefined;
  }

  const [requestType, successType, failureType] = types;
  const base = payload ? { payload } : {};

  dispatch({ ...base, type: requestType });

  return callAPI()
    .then((reply): APICallResult => {
      let data: JsonValue;
      try {
        data = transformResponse(reply);
      } catch (transformError) {
        console.error('Error in transformResponse:', transformError);
        const message = transformError instanceof Error ? transformError.message : 'Failed to transform response';
        dispatch({ ...base, type: failureType, err: message });
        return { ok: false, error: message };
      }
      dispatch({ ...base, type: successType, data });
      return { ok: true, data };
    })
    .catch((error): APICallResult => {
      const { err, status, duplicate } = errorFrom(
        error instanceof Error ? error : new Error('An unknown error occurred')
      );
      console.error('API call failed:', err);
      dispatch({ ...base, type: failureType, err });
      return { ok: false, error: toErrorMessage(err), status, duplicate };
    });
};