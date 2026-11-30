import { useId, type ReactNode, type Ref, type TextareaHTMLAttributes } from 'react'
import { FieldFrame } from './FieldFrame'
import { hintId } from './hint-id'
import { InputBox } from './InputBox'

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: ReactNode
  hint?: ReactNode
  error?: ReactNode
  aside?: ReactNode
  ref?: Ref<HTMLTextAreaElement>
}

/** A labelled multi-line field (notes). */
export function TextArea({
  label,
  hint,
  error,
  aside,
  className,
  id: givenId,
  rows = 3,
  ...rest
}: Props) {
  const autoId = useId()
  const id = givenId ?? autoId
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} aside={aside} className={className}>
      <InputBox multiline invalid={!!error}>
        <textarea
          id={id}
          rows={rows}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? hintId(id) : undefined}
          className="leading-normal"
          {...rest}
        />
      </InputBox>
    </FieldFrame>
  )
}
