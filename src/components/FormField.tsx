import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { cn } from './tokens'

type SharedFieldProps = {
  label: ReactNode
  hint?: ReactNode
  error?: ReactNode
  className?: string
}

function FieldShell({
  id,
  label,
  hint,
  error,
  hintId,
  errorId,
  className,
  children,
}: SharedFieldProps & {
  id: string
  hintId: string
  errorId: string
  children: ReactNode
}) {
  return (
    <div className={cn('sh-field', className)}>
      <label className="sh-field-label" htmlFor={id}>
        {label}
      </label>
      {children}
      {hint && !error && (
        <span id={hintId} className="sh-field-hint">
          {hint}
        </span>
      )}
      {error && (
        <span id={errorId} className="sh-field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

export function InputField({
  label,
  hint,
  error,
  id,
  className,
  ...rest
}: SharedFieldProps & Omit<InputHTMLAttributes<HTMLInputElement>, 'className'>) {
  const generatedId = useId()
  const fieldId = id ?? generatedId
  const hintId = `${fieldId}-hint`
  const errorId = `${fieldId}-error`
  const describedBy = error ? errorId : hint ? hintId : undefined

  return (
    <FieldShell
      id={fieldId}
      label={label}
      hint={hint}
      error={error}
      hintId={hintId}
      errorId={errorId}
      className={className}
    >
      <input
        id={fieldId}
        className="sh-field-control"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
      />
    </FieldShell>
  )
}

export function SelectField({
  label,
  hint,
  error,
  id,
  className,
  children,
  ...rest
}: SharedFieldProps &
  Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'> & {
    children: ReactNode
  }) {
  const generatedId = useId()
  const fieldId = id ?? generatedId
  const hintId = `${fieldId}-hint`
  const errorId = `${fieldId}-error`
  const describedBy = error ? errorId : hint ? hintId : undefined

  return (
    <FieldShell
      id={fieldId}
      label={label}
      hint={hint}
      error={error}
      hintId={hintId}
      errorId={errorId}
      className={className}
    >
      <select
        id={fieldId}
        className="sh-field-control"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
      >
        {children}
      </select>
    </FieldShell>
  )
}

export function TextareaField({
  label,
  hint,
  error,
  id,
  className,
  ...rest
}: SharedFieldProps & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'>) {
  const generatedId = useId()
  const fieldId = id ?? generatedId
  const hintId = `${fieldId}-hint`
  const errorId = `${fieldId}-error`
  const describedBy = error ? errorId : hint ? hintId : undefined

  return (
    <FieldShell
      id={fieldId}
      label={label}
      hint={hint}
      error={error}
      hintId={hintId}
      errorId={errorId}
      className={className}
    >
      <textarea
        id={fieldId}
        className="sh-field-control sh-field-textarea"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
      />
    </FieldShell>
  )
}
