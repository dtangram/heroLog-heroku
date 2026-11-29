import type { JsonValue } from '../../types/json';
import type { ComicBook, ComicBookTitle, Message, Publisher, SaleComic, User, WishlistComic } from '../entities';

/** One problem with a form field, as the API reports it */
export interface FieldError {
  field: string;
  message: string;
}

/** What a failed request leaves in the store: a message, or one per field */
export type ActionError = string | FieldError[];

/**
 * What an action carries besides its reply: the ids it's about, and the record
 * being saved (shown straight away, before the API replies).
 */
export interface ActionPayload {
  id?: string;
  userId?: string;
  titleID?: string;
  collectpubId?: string;
  email?: string;
  token?: string;
  newPassword?: string;
  publisher?: Partial<Publisher>;
  comicbooklist?: Partial<ComicBookTitle>;
  comicbooklistissue?: Partial<ComicBook>;
  messaging?: Partial<Message>;
  sale?: Partial<SaleComic>;
  wishlist?: Partial<WishlistComic>;
  signup?: Partial<User>;
  signin?: { username: string };
}

/**
 * Every action the reducers handle. `data` is the reply's data, which each
 * reducer checks (store/entities.ts) before keeping it.
 */
export type StoreAction = {
  type: string;
  payload?: ActionPayload;
  data?: JsonValue;
  err?: ActionError;
};

/** The parts of a slice that track one request */
export interface RequestStatus {
  isLoading: boolean;
  loadedAt: number;
  error: string | null;
}