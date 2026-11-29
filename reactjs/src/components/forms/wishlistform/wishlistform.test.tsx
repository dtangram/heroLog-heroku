import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Provider } from 'react-redux';
import WishListForm from './WishListForm';
import { mapStateToProps } from './container';
import { makeStore } from '../../../store';
import { aPublisher, aWishlistComic, emptyState, loaded } from '../../../test-fixtures';

/** The collector's publishers, for the Publisher suggestions */
const publishers = {
  byId: { p1: loaded.publisher(aPublisher({ id: 'p1', publisherName: 'DC Comics' })) },
  allIds: ['p1'],
  isLoading: false,
  loadedAt: 1,
  error: null,
};
const publisherStore = () => makeStore({ publishers });

jest.mock('../../../API');
jest.mock('../../../utils/anonymousUser', () => ({ getAnonymousUserId: () => 'anonymous-id' }));
jest.mock('../../scanCoverButton/ScanCoverButton', () => () => null);
jest.mock('../../../hooks/useComicScanner', () => ({
  useComicScanner: () => ({ scanCover: jest.fn(), isScanning: false, scanError: '' }),
}));

const USER_ID = 'user-1';

// A saved comic as the API returns it: issue, volume and year are numbers,
// and the owner is wishUsersId (not userId).
const supermanFromApi = aWishlistComic({
  id: 'comic-superman-25',
  comicBookTitle: 'Superman',
  comicIssue: 25,
  comicBookVolume: null,
  comicBookYear: 2025,
  comicBookPublisher: 'DC Comics',
  comicBookCover: 'superman-25.jpg',
  type: 'regular',
  wishUsersId: USER_ID,
});

// The store after the list page loaded Superman #25
const state = {
  ...emptyState(),
  wishlists: {
    [USER_ID]: {
      byId: { 'comic-superman-25': loaded.wishlistComic(supermanFromApi) },
      allIds: ['comic-superman-25'],
      isLoading: false,
      loadedAt: 1,
      error: null,
    },
  },
};

const renderForm = (path: string, route: string) => {
  const actions = {
    fetchWishList: jest.fn(),
    createWishList: jest.fn().mockResolvedValue(undefined),
    updateWishList: jest.fn().mockResolvedValue(undefined),
  };
  render(
    <Provider store={publisherStore()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={route} element={<WishListForm {...mapStateToProps(state)} {...actions} />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
  return actions;
};

const field = (id: string) => document.getElementById(id) as HTMLInputElement;

describe('WishListForm', () => {
  beforeAll(() => {
    window.scrollTo = jest.fn();
    // Signed in, as in the app
    localStorage.setItem('id', USER_ID);
  });

  afterAll(() => localStorage.removeItem('id'));

  it('starts empty on "Add New", even after another comic was loaded', () => {
    renderForm(`/forms/wishlistform/new/${USER_ID}`, '/forms/wishlistform/new/:userId');

    expect(field('comicBookTitle')).toHaveValue('');
    expect(field('comicIssue')).toHaveValue('');
    expect(screen.queryByAltText(/superman/i)).not.toBeInTheDocument();
    expect(document.querySelector('img[src="superman-25.jpg"]')).toBeNull();
  });

  it('fills in the comic whose Edit was clicked', async () => {
    renderForm('/forms/wishlistform/edit/comic-superman-25', '/forms/wishlistform/edit/:id');

    await waitFor(() => expect(field('comicBookTitle')).toHaveValue('Superman'));
    expect(field('comicIssue')).toHaveValue('25');
    expect(field('comicBookYear')).toHaveValue('2025');
    expect(field('comicBookVolume')).toHaveValue('');
    // Saved as "regular"; the radio button is "Regular cover"
    expect(screen.getByLabelText('Regular cover')).toBeChecked();
  });

  it('submits Update without needing a scan first', async () => {
    const actions = renderForm('/forms/wishlistform/edit/comic-superman-25', '/forms/wishlistform/edit/:id');
    await waitFor(() => expect(field('comicBookTitle')).toHaveValue('Superman'));

    fireEvent.click(screen.getByRole('button', { name: /update/i }));

    await waitFor(() =>
      expect(actions.updateWishList).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'comic-superman-25', comicIssue: '25', comicBookYear: '2025' })
      )
    );
  });

  it('needs an issue and a publisher, like the Sale form', async () => {
    const actions = renderForm('/forms/wishlistform/new/user-1', '/forms/wishlistform/new/:userId');
    fireEvent.change(field('comicBookTitle'), { target: { value: 'Batman' } });
    fireEvent.click(screen.getByRole('button', { name: /submit/i }));

    expect(await screen.findByText('Issue number is required')).toBeInTheDocument();
    expect(screen.getByText('Publisher is required')).toBeInTheDocument();
    expect(actions.createWishList).not.toHaveBeenCalled();
  });

  it("saves the collection's spelling of a publisher you already have", async () => {
    const actions = renderForm('/forms/wishlistform/new/user-1', '/forms/wishlistform/new/:userId');
    fireEvent.change(field('comicBookTitle'), { target: { value: 'Batman' } });
    fireEvent.change(field('comicIssue'), { target: { value: '497' } });
    fireEvent.change(field('comicBookPublisher'), { target: { value: 'DC' } });
    fireEvent.click(screen.getByLabelText('Regular cover'));
    fireEvent.click(screen.getByRole('button', { name: /submit/i }));

    await waitFor(() =>
      expect(actions.createWishList).toHaveBeenCalledWith(expect.objectContaining({ comicBookPublisher: 'DC Comics' }))
    );
  });
});