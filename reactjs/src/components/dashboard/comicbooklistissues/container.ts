import { connect, ConnectedProps } from 'react-redux';
import { 
  fetchComicBooks, 
  deleteComicBook 
} from '../../../store/comicbooklistissues/actions';

import type { RootState } from '../../../store';

function mapStateToProps(state: RootState) {
  const { comicbooklistissues = {} } = state;
  return { comicbooklistissues };
}

const mapDispatchToProps = { 
  fetchComicBooks, 
  deleteComicBook 
};

const connector = connect(mapStateToProps, mapDispatchToProps);

export type ConnectorProps = ConnectedProps<typeof connector>;

export default connector;