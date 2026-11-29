import React from 'react';
import styles from './styles.module.css';

/** A form's errors by field name; an empty or missing entry means no error */
export type FormErrorMap = Partial<Record<string, string>>;

const errorId = (field: string): string => `${field}-error`;

export const errorProps = (field: string, errors: FormErrorMap) =>
  errors[field]
    ? { 'aria-invalid': true, 'aria-describedby': errorId(field) }
    : {};

interface FieldErrorProps {
  field: string;
  errors: FormErrorMap;
}

/** The error for one field, shown right under it */
export const FieldError = ({ field, errors }: FieldErrorProps) => {
  const message = errors[field];
  if (!message) return null;
  return (
    <p id={errorId(field)} className={styles.fieldError} role="alert">
      {message}
    </p>
  );
};

interface FormErrorProps {
  message?: string;
}

/** An error about the whole form (a save that failed), shown above the fields */
export const FormError = ({ message }: FormErrorProps) => {
  if (!message) return null;
  return (
    <p className={styles.formError} role="alert">
      {message}
    </p>
  );
};

export const focusFirstErrorOnSubmit = (root: Document = document): (() => void) => {
  const onSubmit = (event: Event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    requestAnimationFrame(() => {
      form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    });
  };
  root.addEventListener('submit', onSubmit);
  return () => root.removeEventListener('submit', onSubmit);
};