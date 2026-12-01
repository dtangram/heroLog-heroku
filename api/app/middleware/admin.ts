import { Response, NextFunction } from 'express';
import { AuthRequest } from './auth';
import type { ApiResult } from '../types/api';

export const isAdmin = (userId: string | undefined, env: NodeJS.ProcessEnv = process.env): boolean => {
  if (!userId) return false;
  const admins = (env.ADMIN_USER_IDS ?? '').split(',').map(id => id.trim()).filter(Boolean);
  return admins.includes(userId);
};

export const requireAdmin = (req: AuthRequest, res: Response<ApiResult>, next: NextFunction): void => {
  if (!isAdmin(req.user?.id)) {
    res.status(404).json({ success: false, error: 'Not found' });
    return;
  }
  next();
};