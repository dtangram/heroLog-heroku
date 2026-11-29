import { connect, ConnectedProps } from 'react-redux';
import { 
  fetchComicBookTitles, 
  deleteComicBookTitle 
} from '../../../store/comicbooklist/actions';

import type { RootState } from '../../../store';

function mapStateToProps(state: RootState) {
  const { comicbooklists = {} } = state;
  return { comicbooklists };
}

const mapDispatchToProps = { 
  fetchComicBookTitles, 
  deleteComicBookTitle 
};

const connector = connect(mapStateToProps, mapDispatchToProps);

export type ConnectorProps = ConnectedProps<typeof connector>;

export default connector;