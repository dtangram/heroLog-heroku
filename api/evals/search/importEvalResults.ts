import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import db from '../../app/models';
import { caseResultSchema, evalSummarySchema } from '../../app/services/searchEval';
import { ranAtFromFileName, saveEvalRun } from '../../app/services/searchEvalStore';

// Built to dist/evals/search; the results stay in the source folder
const RESULTS_DIR = path.resolve(__dirname, '..', '..', '..', 'evals', 'search', 'results');

const savedSchema = z.object({ summary: evalSummarySchema, results: z.array(caseResultSchema) });

const main = async (): Promise<void> => {
  const files = fs.existsSync(RESULTS_DIR) ? fs.readdirSync(RESULTS_DIR).filter(name => name.endsWith('.json')).sort() : [];
  if (files.length === 0) {
    console.log('No results files to import.');
    return;
  }
  let added = 0;
  for (const file of files) {
    const saved = savedSchema.safeParse(JSON.parse(fs.readFileSync(path.join(RESULTS_DIR, file), 'utf8')));
    const ranAt = ranAtFromFileName(file) ?? fs.statSync(path.join(RESULTS_DIR, file)).mtime;
    if (!saved.success) {
      console.warn(`Skipped ${file}: not an eval results file`);
      continue;
    }
    if (await saveEvalRun({ fileName: file, ranAt, ...saved.data })) {
      added += 1;
      console.log(`Imported ${file}`);
    }
  }
  console.log(`${added} new run${added === 1 ? '' : 's'} imported, ${files.length - added} already there or skipped.`);
};

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.sequelize.close());