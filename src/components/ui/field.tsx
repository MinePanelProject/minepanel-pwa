import type { InputHTMLAttributes, SelectHTMLAttributes, ReactNode } from 'react';

type FieldBase = {
  label: string;
  hint?: string;
  error?: string;
  /** Accessible description that overrides the hint. */
  describedBy?: string;
};

type TextFieldProps = FieldBase &
  InputHTMLAttributes<HTMLInputElement> & {
    as?: 'input';
  };

type SelectFieldProps = FieldBase &
  SelectHTMLAttributes<HTMLSelectElement> & {
    as: 'select';
    children: ReactNode;
  };

/**
 * Labeled form control. `error` renders an accessible inline message and
 * marks the control `aria-invalid`. Autocomplete attributes pass through for
 * password-manager compatibility.
 */
export const Field = (props: TextFieldProps | SelectFieldProps): React.JSX.Element => {
  const { label, hint, error, describedBy, id } = props;
  const errorId = error ? `${id}-error` : undefined;
  const hintId = hint && !error ? `${id}-hint` : undefined;
  const ariaDescribedBy = describedBy ?? errorId ?? hintId;

  return (
    <label className="pwa-field" htmlFor={id}>
      <span className="pwa-field-label">{label}</span>
      {'as' in props && props.as === 'select' ? (
        <select
          {...props}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={ariaDescribedBy}
          className={`pwa-field-input cursor-pointer ${props.className ?? ''}`}
        />
      ) : (
        <input
          {...props}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={ariaDescribedBy}
          className={`pwa-field-input ${props.className ?? ''}`}
        />
      )}
      {error ? (
        <span className="pwa-field-error" id={errorId} role="alert">
          {error}
        </span>
      ) : hint ? (
        <span className="pwa-field-hint" id={hintId}>
          {hint}
        </span>
      ) : null}
    </label>
  );
};
