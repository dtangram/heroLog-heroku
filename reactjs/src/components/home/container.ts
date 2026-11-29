import { connect, ConnectedProps } from 'react-redux';
import { fetchAllSales } from '../../store/saleALL/actions';

import type { RootState } from '../../store';
import type { SaleComic } from '../../store/entities';

function mapStateToProps(state: RootState) {
  const {
    salesALL: { byId, allIds, isLoading },
  } = state;
  
  // Turn the array of ids into an array of objects
  const salesALL = allIds.flatMap((id): SaleComic[] => {
    const sale = byId[id]?.data;
    return sale ? [sale] : [];
  });
  
  return {
    salesALL,
    isLoading,
    user: state.userProfile?.data,  // ✅ Changed from state.user to state.userProfile
  };
}

const mapDispatchToProps = { 
  fetchAllSales 
};

const connector = connect(mapStateToProps, mapDispatchToProps);

export type ConnectorProps = ConnectedProps<typeof connector>;

export default connector;