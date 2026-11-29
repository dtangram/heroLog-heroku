import React, { useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { errorProps, FieldError } from '../fieldError';
import Link from '../../../link';
import SuccessDisplay from '../success';
import { ContainerProps } from './container';
import { getAnonymousUserId } from '../../../utils/anonymousUser';
import { useFormFields } from '../../../hooks/useFormFields';
import { useEditRecord } from '../../../hooks/useEditRecord';
import { useFormSubmit } from '../../../hooks/useFormSubmit';
import { getSubmitLabel, savedMessage } from '../../../utils/forms';
import styles from './styles.module.css';
import Breadcrumbs from '../../breadcrumbs';
import { usePageTitle } from '../../documentTitle';

interface FormState extends Record<string, string> {
  cbTitle: string;
}

interface FormErrorsState extends Partial<Record<string, string>> {
  cbTitle?: string;
}

const INITIAL_FORM_STATE: FormState = { cbTitle: '' };

const ComicBookListTitle = ({
  titlesById,
  createComicBookTitle,
  fetchComicBookTitle,
  updateComicBookTitle,
}: ContainerProps) => {
  const navigate = useNavigate();
  const { id, pubId, publisherName } = useParams();
  const isEditMode = !!id;
  const inputRef = useRef<HTMLInputElement>(null);
  const userId = localStorage.getItem('id') || getAnonymousUserId();
  const listUrl = `/dashboard/${userId}/${pubId}/${publisherName}/comicbooklist`;

  const { formState, setFormState, formErrors, setFormErrors, handleInputChange } =
    useFormFields(INITIAL_FORM_STATE);
  const { cbTitle } = formState;

  // Load the title being edited (the one whose id is in the URL) and fill the form
  const title = id ? titlesById[id] : undefined;
  useEditRecord({
    id,
    record: title,
    fetchRecord: fetchComicBookTitle,
    inputRef,
    toFormState: () => title && setFormState({ cbTitle: title.cbTitle || '' }),
  });

  const validateFields = (): boolean => {
    const errors: FormErrorsState = {};

    if (!cbTitle.trim()) {
      errors.cbTitle = 'Comic Book title is required';
    } else if (!id && !pubId) {
      errors.cbTitle = 'Publisher ID is missing';
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const saveTitle = () =>
    id
      ? updateComicBookTitle({ id, cbTitle: cbTitle.trim() })
      : createComicBookTitle({
          cbTitle: cbTitle.trim(),
          collectpubId: pubId!,
          collectPubName: publisherName || '',
        });

  const { isSubmitting, isSaved, handleSubmit } = useFormSubmit({
    validate: validateFields,
    save: saveTitle,
    onSaved: () => navigate(listUrl),
    onError: message => setFormErrors({ cbTitle: message }),
    failureMessage: 'Failed to save comic book title',
  });

  const showSuccess = !formErrors.cbTitle && isSaved;
  // The same words for the heading and the browser tab
  const pageTitle = isEditMode ? `Edit ${cbTitle || 'Title'}` : `Add a Title to ${publisherName}`;
  usePageTitle(pageTitle);

  return (
    <article id="cbComicBookListTitle" className={styles.cbWrapper}>
      <Breadcrumbs
        items={[
          { label: 'Dashboard', to: `/dashboard/${userId}` },
          { label: publisherName || 'Publisher', to: listUrl },
          { label: pageTitle },
        ]}
      />
      <h1>
        {pageTitle}
        <figure
          className={styles.graphic}
          aria-hidden="true"
        />
      </h1>

      <article className={styles.cbList}>
        {showSuccess && (
          <SuccessDisplay message={savedMessage(cbTitle.trim(), isEditMode, `was added to ${publisherName || 'your collection'}.`)} />
        )}

        <section className={styles.wrapper}>
          <form method="POST" onSubmit={handleSubmit} noValidate>
            <fieldset>
              <label htmlFor="cbTitle">
                Comic Book Title
                <input
                  ref={inputRef}
                  id="cbTitle"
                  {...errorProps('cbTitle', formErrors)}
                  className={styles.inputBorder}
                  type="text"
                  name="cbTitle"
                  value={cbTitle}
                  onChange={handleInputChange}
                  disabled={isSubmitting}
                  required
                />
              </label>
              <FieldError field="cbTitle" errors={formErrors} />
            </fieldset>

            <article>
              <p>
                <Link url={listUrl} title="CANCEL" />
              </p>
              <input
                id="submitQ1"
                className={styles.submit}
                type="submit"
                value={getSubmitLabel(isSubmitting, isEditMode)}
                disabled={isSubmitting}
              />
            </article>
          </form>
        </section>
      </article>
    </article>
  );
};

export default ComicBookListTitle;