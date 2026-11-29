import { connect, ConnectedProps  } from 'react-redux';
import { loginUser } from '../../../store/signin/actions';
import { fetchUserProfile } from '../../../store/user/actions';

import type { RootState } from '../../../store';

const mapStateToProps = (state: RootState) => {
  const { signins, userProfile } = state;
  
  return { 
    user: userProfile,
    signinId: signins.id,
    signinError: signins.error,
  };
};

const mapDispatchToProps = {
  loginUser,
  fetchUserProfile
};

const connector = connect(mapStateToProps, mapDispatchToProps);

export type ConnectorProps = ConnectedProps<typeof connector>;

export default connector;