import React from 'react';
import styles from './styles.module.css';

interface SuccessDisplayProps {
  message: string;
}

const SuccessDisplay = ({ message }: SuccessDisplayProps) => (
  <p className={styles.successSection} role="status">
    <strong>Awesome! </strong>
    {message}
  </p>
);

export default SuccessDisplay;