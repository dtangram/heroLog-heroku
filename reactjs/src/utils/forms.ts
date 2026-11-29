export const getSubmitLabel = (isSubmitting: boolean, isEditMode: boolean): string => {
  if (isSubmitting) return 'SUBMITTING';
  return isEditMode ? 'UPDATE' : 'SUBMIT';
};

/** A saved value as form text: '' for nothing, numbers as digits */
export const toFormText = (value: string | number | null | undefined): string =>
  value === undefined || value === null ? '' : String(value);

/** Form text as a number to keep: null when blank or not a number */
export const toNumberOrNull = (text: string): number | null => {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const number = Number(trimmed);
  return Number.isFinite(number) ? number : null;
};

export type CoverType = 'Regular' | 'Variant' | '';

/**
 * Saved comics and cover scans use "regular" / "variant", but the form's radio
 * buttons use "Regular" / "Variant". This converts either way of writing it, so
 * the right radio button is selected when a form opens or a scan fills it in.
 */
export const toCoverType = (value: string | null | undefined): CoverType => {
  const text = String(value ?? '').trim().toLowerCase();
  if (text === 'regular') return 'Regular';
  if (text === 'variant') return 'Variant';
  return '';
};
/** A comic's name as the forms show it: "Batman #497", or just the title with no issue */
export const comicName = (title: string, issue: string): string =>
  issue.trim() ? `${title.trim()} #${issue.trim()}` : title.trim();

/** What a form says once a save worked, naming what was saved */
export const savedMessage = (name: string, isEdit: boolean, added: string): string =>
  isEdit ? `Saved your changes to ${name}.` : `${name} ${added}`;