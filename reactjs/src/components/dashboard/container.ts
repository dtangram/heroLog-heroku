import { connect, ConnectedProps } from 'react-redux';
import { fetchPublishers, deletePublisher } from '../../store/dashboard/actions';
import Dashboard from './Dashboard';  

import type { RootState } from '../../store';

function mapStateToProps(state: RootState) {
  const { publishers, userProfile } = state;
  
  // Transform publishers into array
  const publishersList = publishers?.allIds
    ?.filter(id => publishers.byId[id]?.data)
    .map(id => publishers.byId[id].data) || [];
  
  return {
    publishers: publishersList,
    isLoading: publishers?.isLoading || false,
    user: userProfile?.data,
  };
}

const mapDispatchToProps = {
  fetchPublishers,
  deletePublisher,
};

const connector = connect(mapStateToProps, mapDispatchToProps);

export type ConnectorProps = ConnectedProps<typeof connector>;
export type { Publisher } from '../../store/entities';

// ✅ Connect and export
export default connector(Dashboard);