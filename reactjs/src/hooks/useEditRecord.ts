import { RefObject, useEffect } from 'react';

interface UseEditRecordOptions {
  /** The :id from the URL; undefined on an "Add" page */
  id: string | undefined;
  /** The record with that id, once it's in the store; the form refills when it changes */
  record: { id: string | number } | undefined | null;
  /** Loads the record by id */
  fetchRecord: (id: string) => void;
  /** Fills the form from the record (only called once the record matches the URL) */
  toFormState: () => void;
  /** First field, focused when the page opens */
  inputRef?: RefObject<HTMLInputElement>;
}

export const useEditRecord = ({
  id,
  record,
  fetchRecord,
  toFormState,
  inputRef,
}: UseEditRecordOptions) => {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (id) fetchRecord(id);
    inputRef?.current?.focus();
    // fetchRecord is a stable Redux action; inputRef is a ref
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (record && id && String(record.id) === id) {
      toFormState();
    }
    // toFormState only calls setFormState, which is stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record, id]);
};