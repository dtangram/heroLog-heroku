/**
 * Records and store state for tests, shaped exactly like what the API sends
 * and the store keeps, so tests need no casts.
 */
import { makeStore, RootState } from './store';
import type {
  ComicBook,
  ComicBookTitle,
  Message,
  Publisher,
  SaleComic,
  User,
  WishlistComic,
} from './store/entities';

export const aPublisher = (overrides: Partial<Publisher> = {}): Publisher => ({
  id: 'pub-1',
  publisherName: 'DC Comics',
  collectpubUsersId: 'user-1',
  ...overrides,
});

export const aTitle = (overrides: Partial<ComicBookTitle> = {}): ComicBookTitle => ({
  id: 'title-1',
  cbTitle: 'Batman',
  collectpubId: 'pub-1',
  ...overrides,
});

export const aComicBook = (overrides: Partial<ComicBook> = {}): ComicBook => ({
  id: 'comic-1',
  title: 'Batman',
  comicIssue: null,
  author: null,
  penciler: null,
  coverartist: null,
  inker: null,
  volume: null,
  year: null,
  type: 'regular',
  comicBookCover: null,
  titleID: 'title-1',
  ...overrides,
});

export const aSale = (overrides: Partial<SaleComic> = {}): SaleComic => ({
  id: 'sale-1',
  comicBookTitle: 'Batman',
  comicIssue: null,
  comicBookVolume: null,
  comicBookYear: null,
  comicBookPublisher: null,
  comicBookCover: null,
  type: 'regular',
  price: null,
  comicCondition: null,
  saleUsersId: 'user-1',
  ...overrides,
});

export const aWishlistComic = (overrides: Partial<WishlistComic> = {}): WishlistComic => ({
  id: 'wish-1',
  comicBookTitle: 'Batman',
  comicIssue: null,
  comicBookVolume: null,
  comicBookYear: null,
  comicBookPublisher: null,
  comicBookCover: null,
  type: 'regular',
  wishUsersId: 'user-1',
  ...overrides,
});

export const aMessage = (overrides: Partial<Message> = {}): Message => ({
  id: 'message-1',
  name: 'Douglas',
  email: 'me@example.com',
  subject: 'Batman #497',
  message: 'Is it still for sale?',
  userSent: null,
  messageUsersId: 'user-1',
  ...overrides,
});

export const aUser = (overrides: Partial<User> = {}): User => ({
  id: 'user-1',
  username: 'dtangram',
  firstname: 'Douglas',
  lastname: 'Tangram',
  email: 'me@example.com',
  type: 'user',
  profilePic: null,
  ...overrides,
});

/** A record as the store keeps it once loaded */
export const loaded = {
  publisher: (data: Publisher) => ({ data, isLoading: false, loadedAt: 1, error: null }),
  title: (data: ComicBookTitle) => ({ data, isLoading: false, loadedAt: 1, error: null }),
  comicBook: (data: ComicBook) => ({ data, isLoading: false, loadedAt: 1, error: null }),
  sale: (data: SaleComic) => ({ data, isLoading: false, loadedAt: 1, error: null }),
  wishlistComic: (data: WishlistComic) => ({ data, isLoading: false, loadedAt: 1, error: null }),
};

/** The store as the app starts, for a test to fill in */
export const emptyState = (): RootState => makeStore().getState();