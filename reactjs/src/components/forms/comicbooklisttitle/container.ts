import { connect, ConnectedProps } from 'react-redux';
import {
  createComicBookTitle,
  fetchComicBookTitle,
  updateComicBookTitle,
} from '../../../store/comicbooklist/actions';

import type { ComicBookTitle } from '../../../store/entities';
import type { RootState } from '../../../store';

export const mapStateToProps = (state: RootState) => {
  const titlesById: Record<string, ComicBookTitle> = {};

  Object.values(state.comicbooklists || {}).forEach(publisher => {
    Object.entries(publisher?.byId || {}).forEach(([titleId, titleState]) => {
      if (titleState?.data) {
        titlesById[titleId] = titleState.data;
      }
    });
  });

  return { titlesById };
};

const mapDispatchToProps = {
  createComicBookTitle,
  fetchComicBookTitle,
  updateComicBookTitle,
};

const connector = connect(mapStateToProps, mapDispatchToProps);

export type ContainerProps = ConnectedProps<typeof connector>;

export default connector;