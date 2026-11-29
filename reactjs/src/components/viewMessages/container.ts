import { connect, ConnectedProps } from 'react-redux';
import {
  fetchMessagings,
  fetchMessaging,
  deleteMessaging,
} from '../../store/messagings/actions';
import { fetchUser } from '../../store/signup/actions';

import type { RootState } from '../../store';
import type { User } from '../../store/entities';

function mapStateToProps(state: RootState) {
  const { messagings = {}, signups } = state;
  
  // Get all user signups for reply functionality
  const allSignups = signups.allIds.flatMap((id): User[] => {
    const user = signups.byId[id]?.data;
    return user ? [user] : [];
  });
  
  return { 
    messagings,
    signups: allSignups
  };
}

const mapDispatchToProps = {
  fetchMessagings,
  fetchMessaging,
  deleteMessaging,
  fetchUser,
};

const connector = connect(mapStateToProps, mapDispatchToProps);

export type ConnectorProps = ConnectedProps<typeof connector>;

export default connector;