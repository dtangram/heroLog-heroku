import container from './container';
import ComicBookListIssues from './ComicBookListIssues';

export type { ComicBook } from '../../../store/entities';
export type { ConnectorProps } from './container';

export default container(ComicBookListIssues);