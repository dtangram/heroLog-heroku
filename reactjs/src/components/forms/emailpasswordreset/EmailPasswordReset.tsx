import React, { useState, useEffect, useRef, ChangeEvent, FormEvent } from 'react';
import { errorProps, FieldError, FormError } from '../fieldError';
import { EMAIL_REGEX } from '../../../constants/forms';
import SuccessDisplay from '../success';
import styles from './styles.module.css';
import { ContainerProps } from './container';

type FormErrorsState = {
  email: string;
  /** A request that failed */
  form?: string;
};


const EmailPasswordReset = ({
  emailPasswordResetUser,  // Fixed: correct casing
}: ContainerProps) => {
 
  const [email, setEmail] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [formErrors, setFormErrors] = useState<FormErrorsState>({
    email: '',
  });
 
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { value } = event.target;
    setEmail(value);
  };

  const validateFields = (): boolean => {
    const isEmailValid = EMAIL_REGEX.test(email);
   
    setFormErrors({
      email: isEmailValid ? '' : 'Enter a valid email address, like name@example.com',
    });
   
    return isEmailValid && email.length > 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
   
    const isValid = validateFields();
   
    if (!isValid || !EMAIL_REGEX.test(email)) {
      return;
    }

    try {
      const outcome = await emailPasswordResetUser({ email });
      if (outcome && !outcome.ok) {
        setFormErrors({ email: '', form: `The reset email wasn't sent: ${outcome.error}` });
        return;
      }
      // The API says the same whether or not the email has an account
      setSuccessMessage(`If an account uses ${email}, we've sent it a link to reset your password.`);
    } catch (error) {
      console.error('Email reset error:', error);
      setFormErrors({ email: '', form: "The reset email wasn't sent. Please try again." });
    }
  };

  const showSuccess = !formErrors.email && Boolean(successMessage);

  return (
    <article id="emailpassReset" className={styles.signupMain}>
      <section className={styles.wrapper}>
        <h1>
          Forgot Your Password?
          <span
            className={styles.graphic}
            aria-hidden="true"
          />
        </h1>

        {showSuccess && <SuccessDisplay message={successMessage} />}

        <form method="POST" onSubmit={handleSubmit} noValidate>
          <FormError message={formErrors.form} />

          <fieldset>
            <label htmlFor="email">
              Enter Your Email
              <input
                ref={inputRef}
                id="email"
                {...errorProps('email', formErrors)}
                className={styles.inputBorder}
                type="email"
                name="email"
                value={email}
                onChange={handleInputChange}
                required
              />
            </label>
            <FieldError field="email" errors={formErrors} />
          </fieldset>

          <input
            id="submitQ1"
            className={styles.submit}
            type="submit"
            value="Submit"
          />
        </form>
      </section>

      <figure className={styles.signBCK} />
    </article>
  );
};

export default EmailPasswordReset;