import { connect, ConnectedProps } from 'react-redux';
import {
  fetchMessagingsSent,
  fetchMessaging,
  deleteMessaging,
} from '../../store/messagings/actions';
import { fetchUser } from '../../store/signup/actions';

import type { RootState } from '../../store';

function mapStateToProps(state: RootState) {
  const { messagings = {} } = state;
  return { messagings };
}

const mapDispatchToProps = {
  fetchMessagingsSent,
  fetchMessaging,
  deleteMessaging,
  fetchUser,
};

const connector = connect(mapStateToProps, mapDispatchToProps);

export type ConnectorProps = ConnectedProps<typeof connector>;

export default connector;