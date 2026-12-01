import { useEffect, useState } from 'react';
import { z } from 'zod';
import API from '../API';

const accessSchema = z.object({ isAdmin: z.boolean() });

export const useIsAdmin = (enabled: boolean): boolean => {
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!enabled || !localStorage.getItem('token')) return undefined;
    let active = true;
    API.get('/admin/access')
      .then(reply => {
        const access = accessSchema.safeParse(reply);
        if (active) setIsAdmin(access.success && access.data.isAdmin);
      })
      .catch(() => {
        if (active) setIsAdmin(false);
      });
    return () => {
      active = false;
    };
  }, [enabled]);

  return isAdmin;
};