import { createHash } from 'crypto';
import { QueryTypes } from 'sequelize';
import { z } from 'zod';
import db from '../models';
import type { JsonValue } from '../types/json';

/** Comics in a storyline don't change, so a list stays good for a month */
export const SEARCH_CACHE_DAYS = 30;

/** "Knightfall  Saga " and "knightfall saga" are the same search */
export const normalizeQuery = (q: string): string => q.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Identifies a search. Changing the prompt version or the model gives new
 * keys, so lists made the old way stop being used.
 */
export const searchCacheKey = (q: string, promptVersion: number, model: string): string =>
  createHash('sha256')
    .update(JSON.stringify({ q: normalizeQuery(q), promptVersion, model }))
    .digest('hex');

const savedRowSchema = z.object({ results: z.array(z.json()) });

/** The saved list for this key, or null if there isn't a recent one */
export const readSearchResults = async (key: string): Promise<JsonValue[] | null> => {
  try {
    const rows = await db.sequelize.query(
      `SELECT results FROM "SearchResults"
        WHERE key = :key AND "updatedAt" > NOW() - make_interval(days => :days)`,
      { replacements: { key, days: SEARCH_CACHE_DAYS }, type: QueryTypes.SELECT }
    );
    const saved = savedRowSchema.safeParse(rows[0]);
    return saved.success ? saved.data.results : null;
  } catch (error) {
    console.warn('⚠️ Saved search results could not be read:', error instanceof Error ? error.message : error);
    return null;
  }
};

/** Keeps the list (given as JSON text) for this key, and clears out expired ones */
export const saveSearchResults = async (key: string, resultsJson: string): Promise<void> => {
  try {
    await db.sequelize.query(
      `INSERT INTO "SearchResults" (key, results, "createdAt", "updatedAt")
       VALUES (:key, CAST(:results AS JSONB), NOW(), NOW())
       ON CONFLICT (key) DO UPDATE SET results = EXCLUDED.results, "updatedAt" = NOW()`,
      { replacements: { key, results: resultsJson }, type: QueryTypes.INSERT }
    );
    await db.sequelize.query(
      `DELETE FROM "SearchResults" WHERE "updatedAt" < NOW() - make_interval(days => :days)`,
      { replacements: { days: SEARCH_CACHE_DAYS }, type: QueryTypes.BULKDELETE }
    );
  } catch (error) {
    console.warn('⚠️ Search results could not be saved:', error instanceof Error ? error.message : error);
  }
};