import { QueryTypes } from 'sequelize';
import { z } from 'zod';
import db from '../models';
import { caseResultSchema, evalSummarySchema } from './searchEval';
import type { CaseResult, EvalSummary } from './searchEval';

/** How many runs the page lists */
export const EVAL_RUNS_SHOWN = 50;

export interface EvalRunToSave {
  fileName: string;
  ranAt: Date;
  summary: EvalSummary;
  results: CaseResult[];
}

/** Saves a run. False when a run with that file name is already saved. */
export const saveEvalRun = async (run: EvalRunToSave): Promise<boolean> => {
  const rows = await db.sequelize.query(
    `INSERT INTO "SearchEvalRuns" ("fileName", model, "promptVersion", summary, results, "createdAt")
     VALUES (:fileName, :model, :promptVersion, CAST(:summary AS JSONB), CAST(:results AS JSONB), :ranAt)
     ON CONFLICT ("fileName") DO NOTHING
     RETURNING id`,
    {
      replacements: {
        fileName: run.fileName,
        model: run.summary.model,
        promptVersion: run.summary.promptVersion,
        summary: JSON.stringify(run.summary),
        results: JSON.stringify(run.results),
        ranAt: run.ranAt.toISOString(),
      },
      type: QueryTypes.SELECT,
    }
  );
  return rows.length > 0;
};

const ranAtSchema = z.union([z.date(), z.string()]).transform(value => new Date(value).toISOString());

const runRowSchema = z.object({
  id: z.coerce.number(),
  fileName: z.string(),
  createdAt: ranAtSchema,
  summary: evalSummarySchema,
});

export type EvalRunRow = z.infer<typeof runRowSchema>;

/** The latest runs, newest first; a row whose summary doesn't check out is left out */
export const listEvalRuns = async (limit: number = EVAL_RUNS_SHOWN): Promise<EvalRunRow[]> => {
  const rows = await db.sequelize.query(
    `SELECT id, "fileName", "createdAt", summary FROM "SearchEvalRuns" ORDER BY "createdAt" DESC, id DESC LIMIT :limit`,
    { replacements: { limit }, type: QueryTypes.SELECT }
  );
  return rows.flatMap(row => {
    const run = runRowSchema.safeParse(row);
    return run.success ? [run.data] : [];
  });
};

const resultsRowSchema = z.object({ results: z.array(caseResultSchema) });

/** Each test search's scores for one run, or null if there's no such run */
export const evalRunResults = async (id: number): Promise<CaseResult[] | null> => {
  const rows = await db.sequelize.query(
    `SELECT results FROM "SearchEvalRuns" WHERE id = :id`,
    { replacements: { id }, type: QueryTypes.SELECT }
  );
  const row = resultsRowSchema.safeParse(rows[0]);
  return row.success ? row.data.results : null;
};

/** A results file's date, from its name (2026-12-01-15-43-21-v2-….json), or null */
export const ranAtFromFileName = (fileName: string): Date | null => {
  const match = fileName.match(/^(\d{4})-(\d{2})-(\d{2})-(\d{2})-(\d{2})-(\d{2})-/);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
};