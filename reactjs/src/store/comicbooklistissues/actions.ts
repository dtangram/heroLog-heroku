import API from '../../API';
import {
  REQ_COMIC_BOOKS_PENDING,
  REQ_COMIC_BOOKS_SUCCESS,
  REQ_COMIC_BOOKS_ERROR,
  REQ_COMIC_BOOK_PENDING,
  REQ_COMIC_BOOK_SUCCESS,
  REQ_COMIC_BOOK_ERROR,
  ADD_COMIC_BOOK_PENDING,
  ADD_COMIC_BOOK_SUCCESS,
  ADD_COMIC_BOOK_ERROR,
  UPDATE_COMIC_BOOK_PENDING,
  UPDATE_COMIC_BOOK_SUCCESS,
  UPDATE_COMIC_BOOK_ERROR,
  DELETE_COMIC_BOOK_PENDING,
  DELETE_COMIC_BOOK_SUCCESS,
  DELETE_COMIC_BOOK_ERROR,
} from '../actionTypes';
import { STORE_CACHE_MS } from '../../constants/store';
import { apiCall, APIThunk } from '../helpers/apiCall';
import type { RootState } from '../index';

export type { ComicBook } from '../entities';

/** A comic book as the form has it: every field is text */
export interface ComicBookForm {
  title: string;
  comicIssue: string;
  author: string;
  penciler: string;
  coverartist: string;
  inker: string;
  volume: string;
  year: string;
  type: string;
  comicBookCover: string;
  titleID?: string;
  /** The title id from the page address, when titleID isn't set */
  coboTitleId?: string;
}



const isCached = (loadedAt: number): boolean => {
  return loadedAt > 0 && Date.now() - loadedAt < STORE_CACHE_MS;
};

const shouldFetchTitleComicBooks = (state: RootState, titleID: string): boolean => {
  const titleState = state.comicbooklistissues[titleID];
  
  if (!titleState) return true;
  if (titleState.isLoading) return false;
  if (!titleState.loadedAt) return true;
  
  return !isCached(titleState.loadedAt);
};

const shouldFetchComicBook = (state: RootState, id: string): boolean => {
  const allTitles = Object.values(state.comicbooklistissues);
  const comicBookState = allTitles.find(title => title.byId[id])?.byId[id];
  
  if (!comicBookState) return true;
  if (comicBookState.isLoading) return false;
  if (!comicBookState.loadedAt) return true;
  
  return !isCached(comicBookState.loadedAt);
};

const validateComicBook = (comicBook: ComicBookForm): void => {
  console.log('🔍 Validating comic book:', comicBook);
  
  if (!comicBook.title?.trim()) {
    throw new Error('Comic book title is required');
  }
  if (!comicBook.type) {
    throw new Error('Comic book type is required');
  }
  
  // ✅ Check both titleID and coboTitleId
  const titleId = comicBook.titleID || comicBook.coboTitleId;
  if (!titleId?.trim()) {
    console.error('❌ Missing titleID. Received:', comicBook);
    throw new Error('Title ID is required. Make sure coboTitleId is passed from the form.');
  }
};

export const fetchComicBooks = (titleID: string): APIThunk => apiCall({
  types: [
    REQ_COMIC_BOOKS_PENDING,
    REQ_COMIC_BOOKS_SUCCESS,
    REQ_COMIC_BOOKS_ERROR,
  ],
  callAPI: () => API.get(`/comicbook/titles/${titleID}`),
  shouldCallAPI: state => shouldFetchTitleComicBooks(state, titleID),
  payload: { titleID },
});

export const fetchComicBook = (id: string): APIThunk => apiCall({
  types: [
    REQ_COMIC_BOOK_PENDING,
    REQ_COMIC_BOOK_SUCCESS,
    REQ_COMIC_BOOK_ERROR,
  ],
  callAPI: () => API.get(`/comicbook/${id}`),
  shouldCallAPI: state => shouldFetchComicBook(state, id),
  payload: { id },
});

/** allowDuplicate: the user has confirmed saving a second copy of an issue they already have */
export interface SaveOptions {
  allowDuplicate?: boolean;
}

export const createComicBook = (comicbooklistissue: ComicBookForm, { allowDuplicate = false }: SaveOptions = {}): APIThunk => {
  validateComicBook(comicbooklistissue);
  
  // ✅ Use titleID or coboTitleId
  const titleID = comicbooklistissue.titleID || comicbooklistissue.coboTitleId;
  
  console.log('📝 Creating comic book with titleID:', titleID);
  
  return apiCall({
    types: [
      ADD_COMIC_BOOK_PENDING,
      ADD_COMIC_BOOK_SUCCESS,
      ADD_COMIC_BOOK_ERROR,
    ],
    callAPI: () => API.post('/comicbook/', {
      title: comicbooklistissue.title.trim(),
      comicIssue: comicbooklistissue.comicIssue,
      author: comicbooklistissue.author.trim(),
      penciler: comicbooklistissue.penciler.trim(),
      coverartist: comicbooklistissue.coverartist.trim(),
      inker: comicbooklistissue.inker.trim(),
      volume: comicbooklistissue.volume,
      year: comicbooklistissue.year,
      type: comicbooklistissue.type,
      comicBookCover: comicbooklistissue.comicBookCover,
      titleID: titleID,  // ✅ Use the resolved titleID
      ...(allowDuplicate ? { allowDuplicate: true } : {}),
    }),
    payload: { 
      titleID: titleID!,
      comicbooklistissue: {
        title: comicbooklistissue.title,
        type: comicbooklistissue.type,
      },
    },
  });
};

export const updateComicBook = (comicbook: ComicBookForm & { id: string }, { allowDuplicate = false }: SaveOptions = {}): APIThunk => {
  if (!comicbook.title?.trim()) {
    throw new Error('Comic book title is required');
  }
  if (!comicbook.type) {
    throw new Error('Comic book type is required');
  }

  const {
    id,
    title,
    comicIssue,
    author,
    penciler,
    coverartist,
    inker,
    volume,
    year,
    type,
    comicBookCover,
    titleID,
  } = comicbook;

  return apiCall({
    types: [
      UPDATE_COMIC_BOOK_PENDING,
      UPDATE_COMIC_BOOK_SUCCESS,
      UPDATE_COMIC_BOOK_ERROR,
    ],
    callAPI: () => API.put(`/comicbook/${id}`, {
      title: title.trim(),
      comicIssue,
      author: author.trim(),
      penciler: penciler.trim(),
      coverartist: coverartist.trim(),
      inker: inker.trim(),
      volume,
      year,
      type,
      comicBookCover,
      ...(allowDuplicate ? { allowDuplicate: true } : {}),
    }),
    payload: { 
      id,
      comicbooklistissue: {
        id,
        titleID,
      },
    },
  });
};

export const deleteComicBook = (id: string): APIThunk => apiCall({
  types: [
    DELETE_COMIC_BOOK_PENDING,
    DELETE_COMIC_BOOK_SUCCESS,
    DELETE_COMIC_BOOK_ERROR,
  ],
  callAPI: () => API.delete(`/comicbook/${id}`, { params: { id } }),
  payload: { id },
});

export default fetchComicBooks;