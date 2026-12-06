import { z } from 'zod';
import type { JsonValue } from '../types/json';

/** Text or nothing */
const nullableText = z.string().nullish().transform(value => value ?? null);
/** A number or nothing */
const nullableNumber = z.number().nullish().transform(value => value ?? null);

export interface Publisher {
  id: string;
  publisherName: string;
  collectpubUsersId: string | null;
  /** From the API's collection summary */
  titleCount?: number;
  issueCount?: number;
  coverUrl?: string | null;
}

const publisherSchema = z.object({
  id: z.string(),
  publisherName: z.string(),
  collectpubUsersId: nullableText,
  titleCount: z.number().optional(),
  issueCount: z.number().optional(),
  coverUrl: z.string().nullish(),
});

export interface ComicBookTitle {
  id: string;
  cbTitle: string;
  collectpubId: string | null;
  /** From the API's collection summary */
  issueCount?: number;
  coverUrl?: string | null;
  firstIssue?: number | null;
  lastIssue?: number | null;
}

const titleSchema = z.object({
  id: z.string(),
  cbTitle: z.string(),
  collectpubId: nullableText,
  issueCount: z.number().optional(),
  coverUrl: z.string().nullish(),
  firstIssue: z.number().nullish(),
  lastIssue: z.number().nullish(),
});

export interface ComicBook {
  id: string;
  title: string;
  comicIssue: string | null;
  author: string | null;
  penciler: string | null;
  coverartist: string | null;
  inker: string | null;
  volume: string | null;
  year: number | null;
  type: string;
  comicBookCover: string | null;
  /** The title this issue belongs to (comicbooktitlerelId in the API) */
  titleID: string;
}

const comicBookSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    comicIssue: nullableText,
    author: nullableText,
    penciler: nullableText,
    coverartist: nullableText,
    inker: nullableText,
    volume: nullableText,
    year: nullableNumber,
    type: z.string(),
    comicBookCover: nullableText,
    comicbooktitlerelId: z.string(),
  })
  .transform(({ comicbooktitlerelId, ...comicBook }) => ({ ...comicBook, titleID: comicbooktitlerelId }));

export interface SaleComic {
  id: string;
  comicBookTitle: string | null;
  comicIssue: number | null;
  comicBookVolume: number | null;
  comicBookYear: number | null;
  comicBookPublisher: string | null;
  comicBookCover: string | null;
  type: string | null;
  /** Dollars as text, e.g. "12.50"; null when the seller hasn't set one */
  price: string | null;
  /** Standard comic grade, e.g. "Near Mint" */
  comicCondition: string | null;
  saleUsersId: string | null;
  /** Home only: the seller's public username */
  sellerUsername?: string | null;
}

const saleSchema = z.object({
  id: z.string(),
  comicBookTitle: nullableText,
  comicIssue: nullableNumber,
  comicBookVolume: nullableNumber,
  comicBookYear: nullableNumber,
  comicBookPublisher: nullableText,
  comicBookCover: nullableText,
  type: nullableText,
  price: nullableText,
  comicCondition: nullableText,
  saleUsersId: nullableText,
  sellerUsername: z.string().nullish(),
});

export interface WishlistComic {
  id: string;
  comicBookTitle: string | null;
  comicIssue: number | null;
  comicBookVolume: number | null;
  comicBookYear: number | null;
  comicBookPublisher: string | null;
  comicBookCover: string | null;
  type: string;
  wishUsersId: string | null;
}

const wishlistSchema = z.object({
  id: z.string(),
  comicBookTitle: nullableText,
  comicIssue: nullableNumber,
  comicBookVolume: nullableNumber,
  comicBookYear: nullableNumber,
  comicBookPublisher: nullableText,
  comicBookCover: nullableText,
  type: z.string(),
  wishUsersId: nullableText,
});

export interface Message {
  id: string;
  name: string | null;
  email: string | null;
  subject: string | null;
  message: string | null;
  /** The sender's user id */
  userSent: string | null;
  messageUsersId: string | null;
  createdAt?: string;
}

const messageSchema = z.object({
  id: z.string(),
  name: nullableText,
  email: nullableText,
  subject: nullableText,
  message: nullableText,
  userSent: nullableText,
  messageUsersId: nullableText,
  createdAt: z.string().optional(),
});

/** A person's account, without the password */
export interface User {
  id: string;
  username: string;
  firstname: string;
  lastname: string;
  email: string;
  type: string;
  profilePic: string | null;
  createdAt?: string;
  updatedAt?: string;
}

const userSchema = z.object({
  id: z.string(),
  username: z.string(),
  firstname: z.string(),
  lastname: z.string(),
  email: z.string(),
  type: z.string(),
  profilePic: nullableText,
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

/** What signing in replies with */
export interface Login {
  id: string;
  token: string;
  username?: string;
  email?: string;
  type?: string;
}

const loginSchema = z.object({
  id: z.string(),
  token: z.string(),
  username: z.string().optional(),
  email: z.string().optional(),
  type: z.string().optional(),
});

/** What the password-reset steps reply with; `username` and `email` only come when a reset link is checked */
export interface ResetReply {
  message: string | null;
  username: string | null;
  email: string | null;
}

const resetReplySchema = z.object({
  message: nullableText,
  data: z.object({ username: nullableText, email: nullableText }).optional(),
});

/** One record, or null if the reply isn't one */
export const parsePublisher = (data: JsonValue | undefined): Publisher | null => {
  const result = publisherSchema.safeParse(data);
  return result.success ? result.data : null;
};
export const parseTitle = (data: JsonValue | undefined): ComicBookTitle | null => {
  const result = titleSchema.safeParse(data);
  return result.success ? result.data : null;
};
export const parseComicBook = (data: JsonValue | undefined): ComicBook | null => {
  const result = comicBookSchema.safeParse(data);
  return result.success ? result.data : null;
};
export const parseSale = (data: JsonValue | undefined): SaleComic | null => {
  const result = saleSchema.safeParse(data);
  return result.success ? result.data : null;
};
export const parseWishlistComic = (data: JsonValue | undefined): WishlistComic | null => {
  const result = wishlistSchema.safeParse(data);
  return result.success ? result.data : null;
};
export const parseMessage = (data: JsonValue | undefined): Message | null => {
  const result = messageSchema.safeParse(data);
  return result.success ? result.data : null;
};
export const parseUser = (data: JsonValue | undefined): User | null => {
  const result = userSchema.safeParse(data);
  return result.success ? result.data : null;
};
export const parseLogin = (data: JsonValue | undefined): Login | null => {
  const result = loginSchema.safeParse(data);
  return result.success ? result.data : null;
};

export const parseResetReply = (data: JsonValue | undefined): ResetReply | null => {
  const result = resetReplySchema.safeParse(data);
  if (!result.success) return null;
  const { message, data: account } = result.data;
  return { message, username: account?.username ?? null, email: account?.email ?? null };
};

/** The records in a list reply; any that don't match are left out */
const listOf = (data: JsonValue | undefined): JsonValue[] => (Array.isArray(data) ? data : []);

export const parsePublishers = (data: JsonValue | undefined): Publisher[] =>
  listOf(data).flatMap(item => parsePublisher(item) ?? []);
export const parseTitles = (data: JsonValue | undefined): ComicBookTitle[] =>
  listOf(data).flatMap(item => parseTitle(item) ?? []);
export const parseComicBooks = (data: JsonValue | undefined): ComicBook[] =>
  listOf(data).flatMap(item => parseComicBook(item) ?? []);
export const parseSales = (data: JsonValue | undefined): SaleComic[] =>
  listOf(data).flatMap(item => parseSale(item) ?? []);
export const parseWishlist = (data: JsonValue | undefined): WishlistComic[] =>
  listOf(data).flatMap(item => parseWishlistComic(item) ?? []);
export const parseMessages = (data: JsonValue | undefined): Message[] =>
  listOf(data).flatMap(item => parseMessage(item) ?? []);
export const parseUsers = (data: JsonValue | undefined): User[] =>
  listOf(data).flatMap(item => parseUser(item) ?? []);

/** A saved record's id (create replies send just { id }) */
export const parseId = (data: JsonValue | undefined): string | null => {
  const result = z.object({ id: z.string() }).safeParse(data);
  return result.success ? result.data.id : null;
};