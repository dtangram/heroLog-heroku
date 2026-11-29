import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { errorProps, FieldError, FormError, focusFirstErrorOnSubmit } from '.';

const errors = { title: 'Comic book title is required', comicIssue: '' };

const Form = () => (
  <form>
    <label htmlFor="title">
      Title
      <input id="title" {...errorProps('title', errors)} />
    </label>
    <FieldError field="title" errors={errors} />
    <label htmlFor="comicIssue">
      Issue
      <input id="comicIssue" {...errorProps('comicIssue', errors)} />
    </label>
    <FieldError field="comicIssue" errors={errors} />
  </form>
);

describe('FieldError', () => {
  it('shows the error under its field, and the field is read with it', () => {
    render(<Form />);

    const title = screen.getByLabelText('Title');
    expect(title).toHaveAttribute('aria-invalid', 'true');
    expect(title).toHaveAccessibleDescription('Comic book title is required');
  });

  it('leaves a field without an error alone', () => {
    render(<Form />);

    const issue = screen.getByLabelText('Issue');
    expect(issue).not.toHaveAttribute('aria-invalid');
    expect(issue).not.toHaveAttribute('aria-describedby');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });
});

describe('FormError', () => {
  it('shows nothing without a message', () => {
    const { container } = render(<FormError />);
    expect(container).toBeEmptyDOMElement();
  });

  it('announces a message about the whole form', () => {
    render(<FormError message="Your profile wasn't saved: Network Error" />);
    expect(screen.getByRole('alert')).toHaveTextContent("Your profile wasn't saved");
  });
});

describe('focusFirstErrorOnSubmit', () => {
  it('moves focus to the first field with an error after a submit', async () => {
    const stop = focusFirstErrorOnSubmit();
    const { container } = render(<Form />);
    const form = container.querySelector('form');
    if (!form) throw new Error('no form');

    fireEvent.submit(form);

    await new Promise(resolve => requestAnimationFrame(resolve));
    expect(screen.getByLabelText('Title')).toHaveFocus();
    stop();
  });
});