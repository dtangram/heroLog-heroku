import { connect } from 'react-redux';
import type { RootState } from '../../../store';
import { fetchSale, createSale, updateSale } from '../../../store/sale/actions';
import type { SaleComic } from '../../../store/entities';
import SaleForm from './SaleForm';

export const mapStateToProps = (state: RootState) => {
  const salesById: Record<string, SaleComic> = {};

  Object.values(state.sales || {}).forEach(userState => {
    Object.entries(userState?.byId || {}).forEach(([comicId, comicState]) => {
      if (comicState?.data) {
        salesById[comicId] = comicState.data;
      }
    });
  });

  return { salesById };
};

const mapDispatchToProps = {
  fetchSale,
  createSale,
  updateSale
};

export default connect(mapStateToProps, mapDispatchToProps)(SaleForm);