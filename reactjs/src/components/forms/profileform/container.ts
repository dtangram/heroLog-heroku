import { connect } from 'react-redux';
import type { RootState } from '../../../store';
import type { User } from '../../../store/entities';
import { fetchUser, updateUser } from '../../../store/signup/actions';
import ProfileForm from './ProfileForm';

const mapStateToProps = (state: RootState) => {
  const userId = localStorage.getItem('id') || '';
  
  const defaultUser: User = {
    id: '',
    firstname: '',
    lastname: '',
    username: '',
    email: '',
    type: '',
    profilePic: null
  };
  
  const userState = state.signups.byId[userId];
  const signup = userState?.data || defaultUser;
  
  return { signup };
};

const mapDispatchToProps = {
  fetchUser,
  updateUser
};

export default connect(mapStateToProps, mapDispatchToProps)(ProfileForm);