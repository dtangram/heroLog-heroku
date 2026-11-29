import type { ActionError } from './types';

/** An action's error as one line of text, for slices that keep a single message */
export const errorText = (err: ActionError | undefined, fallback = 'Unknown error'): string => {
  if (Array.isArray(err)) return err.map(item => item.message).join(', ') || fallback;
  return err || fallback;
};