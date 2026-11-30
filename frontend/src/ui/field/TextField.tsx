import { useId, type InputHTMLAttributes, type ReactNode, type Ref } from 'react'
import { FieldFrame } from './FieldFrame'
import { hintId } from './hint-id'
import { InputBox } from './InputBox'

export type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & {
  label: ReactNode
  icon?: ReactNode
  trailing?: ReactNode
  hint?: ReactNode
  error?: ReactNode
  aside?: ReactNode
  size?: 'sm' | 'md' | 'auth'
  inputClassName?: string
  ref?: Ref<HTMLInputElement>
}

/** A labelled single-line field. */
export function TextField({
  label,
  icon,
  trailing,
  hint,
  error,
  aside,
  size,
  className,
  inputClassName,
  id: givenId,
  ...input
}: TextFieldProps) {
  const autoId = useId()
  const id = givenId ?? autoId
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} aside={aside} className={className}>
      <InputBox icon={icon} trailing={trailing} invalid={!!error} size={size}>
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? hintId(id) : undefined}
          className={inputClassName}
          {...input}
        />
      </InputBox>
    </FieldFrame>
  )
}
