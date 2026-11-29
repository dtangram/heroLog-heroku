import { showConfirm } from '../components/dialog';
import type { APICallResult, DuplicateMatch, SaveOutcome } from '../store/helpers/apiCall';

/** The duplicate the API reported, if the save was refused for that reason. */
export const duplicateIn = (outcome: APICallResult | undefined): DuplicateMatch | null =>
  outcome && !outcome.ok && outcome.duplicate ? outcome.duplicate : null;

export const saveUnlessDuplicate = async (
  save: (allowDuplicate: boolean) => SaveOutcome
): Promise<APICallResult | undefined> => {
  const outcome = await save(false);
  const duplicate = duplicateIn(outcome);
  if (!duplicate || !duplicate.canSaveAnyway) return outcome;

  const confirmed = await showConfirm(
    `You already have ${duplicate.name}. Do you want to save another copy?`,
    { title: 'Already in your collection', confirmLabel: 'Save another copy', cancelLabel: "Don't save" }
  );
  if (confirmed) return save(true);

  return { ok: false, error: `Not saved. You already have ${duplicate.name}.` };
};