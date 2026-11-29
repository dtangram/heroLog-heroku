import React, { useCallback, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { errorProps, FieldError, FormError } from '../fieldError';
import Link from '../../../link';
import SuccessDisplay from '../success';
import { ContainerProps } from './container';
import { getAnonymousUserId } from '../../../utils/anonymousUser';
import { ScanResult } from '../../../hooks/useComicScanner';
import { useFormFields } from '../../../hooks/useFormFields';
import { useEditRecord } from '../../../hooks/useEditRecord';
import { useCoverUpload } from '../../../hooks/useCoverUpload';
import { useCoverScan } from '../../../hooks/useCoverScan';
import { useFormSubmit } from '../../../hooks/useFormSubmit';
import { comicName, getSubmitLabel, savedMessage, toCoverType, toFormText } from '../../../utils/forms';
import CoverPicker from '../../coverPicker/CoverPicker';
import styles from './styles.module.css';
import { saveUnlessDuplicate } from '../../../utils/duplicates';
import type { ComicBookForm } from '../../../store/comicbooklistissues/actions';
import Breadcrumbs from '../../breadcrumbs';
import CoverTypeField from '../coverType';
import { usePageTitle } from '../../documentTitle';
import { COMIC_SCAN_FIELDS } from '../../../constants/covers';
import { MAX_YEAR_LENGTH, MIN_YEAR } from '../../../constants/forms';

interface FormState extends Record<string, string> {
  title: string;
  comicIssue: string;
  author: string;
  penciler: string;
  coverartist: string;
  inker: string;
  volume: string;
  year: string;
  comicBookCover: string;
  type: 'Regular' | 'Variant' | '';
}

interface FormErrorsState extends Partial<Record<string, string>> {
  title?: string;
  comicIssue?: string;
  type?: string;
  year?: string;
  /** A save that failed, or an issue with no title to go in */
  form?: string;
}

const INITIAL_FORM_STATE: FormState = {
  title: '',
  comicIssue: '',
  author: '',
  penciler: '',
  coverartist: '',
  inker: '',
  volume: '',
  year: '',
  comicBookCover: '',
  type: '',
};

const getMaxYear = () => new Date().getFullYear() + 1;

const ComicBookComponent = ({
  comicBooksById,
  createComicBook,
  fetchComicBook,
  fetchComicBooks,
  updateComicBook,
}: ContainerProps) => {
  const navigate = useNavigate();
  const { id, coboTitleId, cbTitle, pubId, publisherName } = useParams();
  const inputRef = useRef<HTMLInputElement>(null);
  const userId = localStorage.getItem('id') || getAnonymousUserId();
  const listUrl = `/dashboard/${userId}/${pubId}/${publisherName}/${coboTitleId}/${cbTitle}/comicbooklistissues`;

  const {
    formState,
    setFormState,
    formErrors,
    setFormErrors,
    setField,
    handleInputChange,
    handleNumberChange,
    handleTypeChange,
  } = useFormFields(INITIAL_FORM_STATE);

  useEffect(() => {
    if (!coboTitleId && !id) {
      console.warn('⚠️ Warning: coboTitleId is missing. Form may fail on submit.');
    }
  }, [id, coboTitleId]);

  // Load the comic being edited (the one whose id is in the URL) and fill the form
  const comicbook = id ? comicBooksById[id] : undefined;
  useEditRecord({
    id,
    record: comicbook,
    fetchRecord: fetchComicBook,
    inputRef,
    toFormState: () =>
      comicbook && setFormState({
        title: comicbook.title || '',
        comicIssue: toFormText(comicbook.comicIssue),
        author: comicbook.author || '',
        penciler: comicbook.penciler || '',
        coverartist: comicbook.coverartist || '',
        inker: comicbook.inker || '',
        volume: toFormText(comicbook.volume),
        year: toFormText(comicbook.year),
        comicBookCover: comicbook.comicBookCover || '',
        type: toCoverType(comicbook.type),
      }),
  });

  const { handleScanCover, scanNewCover, isScanning, scanError } = useCoverScan(
    formState.comicBookCover,
    useCallback(
      (result: ScanResult) =>
        setFormState(prev => ({
          ...prev,
          title: result.title || result.comicBookTitle || prev.title,
          comicIssue: result.comicIssue || prev.comicIssue,
          volume: result.volume || result.comicBookVolume || prev.volume,
          year: result.year || result.comicBookYear || prev.year,
          author: result.author || prev.author,
          penciler: result.penciler || prev.penciler,
          inker: result.inker || prev.inker,
          coverartist: result.coverartist || prev.coverartist,
          type: toCoverType(result.type) || prev.type,
        })),
      [setFormState]
    ),
    COMIC_SCAN_FIELDS
  );

  // The title as it is now, for deciding whether to scan a new cover straight away
  const titleRef = useRef(formState.title);
  titleRef.current = formState.title;

  const { isUploading, handleFileInputChange } = useCoverUpload(
    useCallback(url => {
      setField('comicBookCover', url);
      // Nothing typed yet: fill the form from the cover straight away.
      // Once there's a title, scanning waits for the button, so it never
      // overwrites what's been entered.
      if (!titleRef.current.trim()) scanNewCover(url);
    }, [setField, scanNewCover])
  );

  const validateFields = (): boolean => {
    const errors: FormErrorsState = {};

    if (!formState.title.trim()) {
      errors.title = 'Comic book title is required';
    }

    if (!formState.comicIssue.trim()) {
      errors.comicIssue = 'Issue number is required';
    }

    if (!formState.type) {
      errors.type = 'Please select regular or variant';
    }

    // Year is optional, but must be in the range the API accepts
    if (formState.year.trim() !== '') {
      const year = Number(formState.year);
      const maxYear = getMaxYear();
      if (!Number.isInteger(year) || year < MIN_YEAR || year > maxYear) {
        errors.year = `Year must be between ${MIN_YEAR} and ${maxYear}`;
      }
    }

    // A new comic needs the title it belongs to
    if (!id && !coboTitleId) {
      errors.form = 'This issue has no title to go in. Go back to the title and add it from there.';
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const saveComicBook = () => {
    const comicBookData: ComicBookForm = {
      title: formState.title.trim(),
      comicIssue: formState.comicIssue,
      author: formState.author.trim(),
      penciler: formState.penciler.trim(),
      coverartist: formState.coverartist.trim(),
      inker: formState.inker.trim(),
      volume: formState.volume,
      year: formState.year,
      type: formState.type,
      comicBookCover: formState.comicBookCover,
      titleID: coboTitleId,
    };
    // If this issue is already in the list, ask before saving a second copy
    return saveUnlessDuplicate(allowDuplicate =>
      id
        ? updateComicBook({ id, ...comicBookData }, { allowDuplicate })
        : createComicBook(comicBookData, { allowDuplicate })
    );
  };

  const { isSubmitting, isSaved, handleSubmit } = useFormSubmit({
    validate: validateFields,
    save: saveComicBook,
    onSaved: () => {
      if (coboTitleId) fetchComicBooks(coboTitleId);
      navigate(listUrl, { state: { refetch: true, timestamp: Date.now() } });
    },
    onError: message => setFormErrors({ form: message }),
    failureMessage: 'Failed to save comic book',
  });

  const showSuccess = !formErrors.title && !formErrors.type && isSaved;
  const isEditMode = !!id;
  // The same words for the heading and the browser tab
  const pageTitle = isEditMode
    ? `Edit ${[formState.title || cbTitle, formState.comicIssue && `#${formState.comicIssue}`].filter(Boolean).join(' ')}`
    : `Add an Issue to ${cbTitle}`;
  usePageTitle(pageTitle);
  const cancelUrl = listUrl;

  return (
    <article id="cbComicForm" className={styles.cbWrapper}>
      <Breadcrumbs
        items={[
          { label: 'Dashboard', to: `/dashboard/${userId}` },
          { label: publisherName || 'Publisher', to: `/dashboard/${userId}/${pubId}/${publisherName}/comicbooklist` },
          { label: cbTitle || 'Title', to: listUrl },
          { label: pageTitle },
        ]}
      />
      <h1>
        {pageTitle}
        <figure className={styles.graphic} aria-hidden="true" />
      </h1>

      <article className={styles.cbList}>
        {showSuccess && (
          <SuccessDisplay
            message={savedMessage(comicName(formState.title, formState.comicIssue), isEditMode, 'was added to your collection.')}
          />
        )}

        <section className={styles.wrapper}>
          <form method="POST" onSubmit={handleSubmit} noValidate>
            <FormError message={formErrors.form} />

            <figure style={{ display: formState.comicBookCover ? 'inline-block' : 'none' }}>
              <img 
                src={formState.comicBookCover} 
                alt={formState.title || 'Comic book cover'} 
              />
            </figure>

            <article>
              <fieldset>
                <CoverPicker
                  label="Cover"
                  hasCover={Boolean(formState.comicBookCover)}
                  isUploading={isUploading}
                  disabled={isSubmitting}
                  onFileChange={handleFileInputChange}
                  onScan={handleScanCover}
                  isScanning={isScanning}
                  scanError={scanError}
                />

                <label htmlFor="title">
                  Title *
                  <input
                    ref={inputRef}
                    id="title"
                    {...errorProps('title', formErrors)}
                    className={styles.inputBorder}
                    type="text"
                    name="title"
                    value={formState.title}
                    onChange={handleInputChange}
                    disabled={isSubmitting}
                    required
                  />
                </label>
                <FieldError field="title" errors={formErrors} />

                <label htmlFor="comicIssue">
                  Issue *
                  <input
                    id="comicIssue"
                    {...errorProps('comicIssue', formErrors)}
                    className={styles.inputBorder}
                    type="text"
                    inputMode="numeric"
                    name="comicIssue"
                    value={formState.comicIssue}
                    onChange={(e) => handleNumberChange(e, 'comicIssue')}
                    disabled={isSubmitting}
                    required
                  />
                </label>
                <FieldError field="comicIssue" errors={formErrors} />

                <label htmlFor="author">
                  Author/Writer
                  <input
                    id="author"
                    className={styles.inputBorder}
                    type="text"
                    name="author"
                    value={formState.author}
                    onChange={handleInputChange}
                    disabled={isSubmitting}
                  />
                </label>

                <label htmlFor="penciler">
                  Penciler
                  <input
                    id="penciler"
                    className={styles.inputBorder}
                    type="text"
                    name="penciler"
                    value={formState.penciler}
                    onChange={handleInputChange}
                    disabled={isSubmitting}
                  />
                </label>

                <label htmlFor="coverartist">
                  Cover Artist
                  <input
                    id="coverartist"
                    className={styles.inputBorder}
                    type="text"
                    name="coverartist"
                    value={formState.coverartist}
                    onChange={handleInputChange}
                    disabled={isSubmitting}
                  />
                </label>
              </fieldset>

              <fieldset>
                <label htmlFor="inker">
                  Inker
                  <input
                    id="inker"
                    className={styles.inputBorder}
                    type="text"
                    name="inker"
                    value={formState.inker}
                    onChange={handleInputChange}
                    disabled={isSubmitting}
                  />
                </label>

                <label htmlFor="volume">
                  Volume
                  <input
                    id="volume"
                    className={styles.inputBorder}
                    type="text"
                    name="volume"
                    value={formState.volume}
                    onChange={(e) => handleNumberChange(e, 'volume')}
                    disabled={isSubmitting}
                  />
                </label>

                <label htmlFor="year">
                  Year
                  <input
                    id="year"
                    {...errorProps('year', formErrors)}
                    className={styles.inputBorder}
                    type="text"
                    maxLength={MAX_YEAR_LENGTH}
                    name="year"
                    value={formState.year}
                    onChange={(e) => handleNumberChange(e, 'year')}
                    disabled={isSubmitting}
                  />
                </label>
                <FieldError field="year" errors={formErrors} />
              </fieldset>
            </article>

            <CoverTypeField value={formState.type} onChange={handleTypeChange} disabled={isSubmitting} errors={formErrors} />

            <article>
              <p>
                <Link url={cancelUrl} title="CANCEL" />
              </p>

              <input
                id="submitQ1"
                className={styles.submit}
                type="submit"
                value={getSubmitLabel(isSubmitting, isEditMode)}
                disabled={isSubmitting || isUploading}
              />
            </article>
          </form>
        </section>
      </article>
    </article>
  );
};

export default ComicBookComponent;