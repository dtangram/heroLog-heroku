import { connect, ConnectedProps } from 'react-redux';
import {
  createPublisher,
  fetchPublisher,
  updatePublisher,
} from '../../../store/dashboard/actions';

import type { Publisher } from '../../../store/entities';
import type { RootState } from '../../../store';

export const mapStateToProps = (state: RootState) => {
  const publishersById: Record<string, Publisher> = {};

  Object.entries(state.publishers?.byId || {}).forEach(([publisherId, publisherState]) => {
    if (publisherState?.data) {
      publishersById[publisherId] = publisherState.data;
    }
  });

  return { publishersById };
};

const mapDispatchToProps = {
  createPublisher,
  fetchPublisher,
  updatePublisher,
};

const connector = connect(mapStateToProps, mapDispatchToProps);

export type ContainerProps = ConnectedProps<typeof connector>;

export default connector;