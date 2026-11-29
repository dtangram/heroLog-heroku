// container.ts
// NOTE: This HOC pattern is maintained for compatibility, but modern React
// apps should use hooks (useSelector/useDispatch) directly in components instead

import { connect, ConnectedProps } from 'react-redux';
import {
  passwordResetUser,
  updatePasswordResetUser,
} from '../../../store/passwordreset/actions';
import { fetchUserProfile } from '../../../store/user/actions';

import type { RootState } from '../../../store';

const mapStateToProps = (state: RootState) => ({
  passwordreset: state.passwordresets,
  user: state.userProfile,
});

const mapDispatchToProps = {
  passwordResetUser,
  updatePasswordResetUser,
  fetchUserProfile,
};

const connector = connect(mapStateToProps, mapDispatchToProps);

export type ContainerProps = ConnectedProps<typeof connector>;

export default connector;