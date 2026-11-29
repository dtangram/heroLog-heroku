import { connect, ConnectedProps } from 'react-redux';
import { 
  createComicBook,
  fetchComicBook,
  updateComicBook,
  deleteComicBook
} from '../../../store/comicbooklistissues/actions';
import { fetchComicBooks } from '../../../store/comicbooklistissues/actions';

import type { ComicBook } from '../../../store/entities';
import type { RootState } from '../../../store';

/**
 * Every loaded comic book, keyed by its id, across all titles.
 * The form picks the one matching the :id in the URL. (Previously this
 * returned whichever comic was stored last, so Edit could open the wrong one.)
 */
export const mapStateToProps = (state: RootState) => {
  const comicBooksById: Record<string, ComicBook> = {};

  Object.values(state.comicbooklistissues || {}).forEach(title => {
    Object.entries(title?.byId || {}).forEach(([comicBookId, comicBookState]) => {
      if (comicBookState?.data) {
        comicBooksById[comicBookId] = comicBookState.data;
      }
    });
  });

  return { comicBooksById };
};

const mapDispatchToProps = {
  createComicBook,
  fetchComicBook,
  fetchComicBooks,
  updateComicBook,
  deleteComicBook,
};

const connector = connect(mapStateToProps, mapDispatchToProps);

export type ContainerProps = ConnectedProps<typeof connector>;

export default connector;