import {
  combineReducers,
  legacy_createStore as createStore,
  applyMiddleware,
  compose,
} from 'redux';
import { useDispatch } from 'react-redux';
import { withExtraArgument, ThunkDispatch } from 'redux-thunk';
import { createLogger } from 'redux-logger';
import publishers from './dashboard/reducer';
import comicbooklists from './comicbooklist/reducer';
import comicbooklistissues from './comicbooklistissues/reducer';
import messagings from './messagings/reducer';
import sales from './sale/reducer';
import salesALL from './saleALL/reducer';
import signups from './signup/reducer';
import signins from './signin/reducer';
import emailpasswordresets from './emailpasswordreset/reducer';
import passwordresets from './passwordreset/reducer';
import wishlists from './wishlist/reducer';
import userProfile from './user/reducer';
import type { StoreAction } from './helpers/types';

// Type for Redux DevTools extension
interface WindowWithDevTools extends Window {
  __REDUX_DEVTOOLS_EXTENSION_COMPOSE__?: typeof compose;
}

declare const window: WindowWithDevTools;

// Combine reducers
const rootReducer = combineReducers({
  publishers,
  comicbooklists,
  comicbooklistissues,
  messagings,
  sales,
  salesALL,
  signups,
  signins,
  emailpasswordresets,
  passwordresets,
  wishlists,
  userProfile,
});

/** Everything in the store, exactly as the reducers keep it */
export type RootState = ReturnType<typeof rootReducer>;

/** dispatch: takes store actions, and API actions (thunks) which return their result */
export type AppDispatch = ThunkDispatch<RootState, undefined, StoreAction>;

/** The store's dispatch, typed for API actions */
export const useAppDispatch = useDispatch.withTypes<AppDispatch>();

// API actions are thunks (store/helpers/apiCall.ts)
const thunk = withExtraArgument<RootState, StoreAction, undefined>(undefined);

// Only log actions in development
const middleware =
  process.env.NODE_ENV === 'development' ? applyMiddleware(thunk, createLogger()) : applyMiddleware(thunk);

// Set up Redux DevTools Extension
const composeEnhancers = window.__REDUX_DEVTOOLS_EXTENSION_COMPOSE__ || compose;

/** A new store; the app uses one, and a test can start one with some state already in it */
export const makeStore = (preloadedState?: Partial<RootState>) =>
  createStore(rootReducer, preloadedState, composeEnhancers(middleware));

const store = makeStore();

export default store;