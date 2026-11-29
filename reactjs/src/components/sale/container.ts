import { connect, ConnectedProps } from 'react-redux';
import { fetchSales, deleteSale } from '../../store/sale/actions';

import type { RootState } from '../../store';

function mapStateToProps(state: RootState) {
  const { sales = {} } = state;
  return { sales };
}

const mapDispatchToProps = { 
  fetchSales, 
  deleteSale 
};

const connector = connect(mapStateToProps, mapDispatchToProps);

export type ConnectorProps = ConnectedProps<typeof connector>;

export default connector;