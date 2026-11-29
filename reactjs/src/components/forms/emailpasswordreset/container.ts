import { connect, ConnectedProps } from 'react-redux';
import { emailPasswordResetUser } from '../../../store/emailpasswordreset/actions';

import type { RootState } from '../../../store';

const mapStateToProps = (state: RootState) => ({
  emailpasswordreset: state.emailpasswordresets,
});

const mapDispatchToProps = {
  emailPasswordResetUser,
};

const connector = connect(mapStateToProps, mapDispatchToProps);

export type ContainerProps = ConnectedProps<typeof connector>;

export default connector;