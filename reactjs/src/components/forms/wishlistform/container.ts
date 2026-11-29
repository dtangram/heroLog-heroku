import { connect } from 'react-redux';
import type { RootState } from '../../../store';
import { 
  fetchWishlist, 
  addToWishlist, 
  updateWishlist,
} from '../../../store/wishlist/actions';
import type { WishlistComic } from '../../../store/entities';
import WishListForm from './WishListForm';

export const mapStateToProps = (state: RootState) => {
  const wishlistsById: Record<string, WishlistComic> = {};

  Object.values(state.wishlists || {}).forEach(userState => {
    Object.entries(userState?.byId || {}).forEach(([comicId, comicState]) => {
      if (comicState?.data) {
        wishlistsById[comicId] = comicState.data;
      }
    });
  });

  return { wishlistsById };
};

const mapDispatchToProps = {
  fetchWishList: fetchWishlist,
  createWishList: addToWishlist,
  updateWishList: updateWishlist,
};

export default connect(mapStateToProps, mapDispatchToProps)(WishListForm);