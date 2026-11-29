import { connect, ConnectedProps } from 'react-redux';
import { loginUser } from '../../store/signin/actions';
import { logout, fetchUserProfile } from '../../store/user/actions';

import type { RootState } from '../../store';

function mapStateToProps(state: RootState) {
  const { userProfile, signins } = state;
  return { user: userProfile, signins };
}

const mapDispatchToProps = {
  loginUser,
  fetchUserProfile,
  logout,
};

const connector = connect(mapStateToProps, mapDispatchToProps);

export type ConnectorProps = ConnectedProps<typeof connector>;

export default connector;