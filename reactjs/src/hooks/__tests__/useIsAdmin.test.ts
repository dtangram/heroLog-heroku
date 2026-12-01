import { renderHook, waitFor } from '@testing-library/react';
import API from '../../API';
import { useIsAdmin } from '../useIsAdmin';

jest.mock('../../API');

describe('useIsAdmin', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
  });

  it('is true when the API says so', async () => {
    localStorage.setItem('token', 'account-token');
    (API.get as jest.Mock).mockResolvedValue({ success: true, isAdmin: true });
    const { result } = renderHook(() => useIsAdmin(true));

    await waitFor(() => expect(result.current).toBe(true));
    expect(API.get).toHaveBeenCalledWith('/admin/access');
  });

  it('is false for anyone else, or when the reply is wrong', async () => {
    localStorage.setItem('token', 'account-token');
    (API.get as jest.Mock).mockResolvedValue({ success: true });
    const { result } = renderHook(() => useIsAdmin(true));

    await waitFor(() => expect(API.get).toHaveBeenCalled());
    expect(result.current).toBe(false);
  });

  it("doesn't ask when signed out or not on your own profile", () => {
    renderHook(() => useIsAdmin(true));
    localStorage.setItem('token', 'account-token');
    renderHook(() => useIsAdmin(false));

    expect(API.get).not.toHaveBeenCalled();
  });
});