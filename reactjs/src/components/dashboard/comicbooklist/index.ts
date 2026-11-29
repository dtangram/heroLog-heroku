import container from './container';
import ComicBookList from './ComicBookList';

export type { ComicBookTitle } from '../../../store/entities';
export type { ConnectorProps } from './container';

export default container(ComicBookList);