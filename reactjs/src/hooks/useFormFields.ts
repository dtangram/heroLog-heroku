import { ChangeEvent, useCallback, useState } from 'react';
import { DIGITS_ONLY } from '../constants/forms';

/** A form's values by field name; every field is text while it's being typed */
export type FormValues = Record<string, string>;

/** A form's errors by field name; a field without an error has no entry */
export type FieldErrors = Partial<Record<string, string>>;

const NO_ERRORS: FieldErrors = {};

export const useFormFields = (initialState: FormValues) => {
  const [formState, setFormState] = useState(initialState);
  const [formErrors, setFormErrors] = useState(NO_ERRORS);

  /** Remove a field's error (removed, not set to undefined, so the error list never shows a blank). */
  const clearFieldError = useCallback((field: string) => {
    setFormErrors(prev => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }, []);

  const setField = useCallback(
    (field: string, value: string) => {
      setFormState(prev => ({ ...prev, [field]: value }));
      clearFieldError(field);
    },
    [clearFieldError]
  );

  /** Text inputs: uses the input's name attribute as the field. */
  const handleInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const { name, value } = event.target;
      setField(name, value);
    },
    [setField]
  );

  /** Number inputs: accepts digits only, so letters typed into Issue or Year are ignored. */
  const handleNumberChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>, field: string) => {
      const { value } = event.target;
      if (value === '' || DIGITS_ONLY.test(value)) {
        setField(field, value);
      }
    },
    [setField]
  );

  /** The regular / variant cover radio buttons. */
  const handleTypeChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      setField('type', event.target.value);
    },
    [setField]
  );

  return {
    formState,
    setFormState,
    formErrors,
    setFormErrors,
    setField,
    clearFieldError,
    handleInputChange,
    handleNumberChange,
    handleTypeChange,
  };
};