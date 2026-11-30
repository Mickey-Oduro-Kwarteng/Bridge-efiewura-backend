import { useState, type ReactNode } from 'react'
import { Eye, EyeOff, KeyRound } from 'lucide-react'
import { IconButton } from '../button/IconButton'
import { TextField, type TextFieldProps } from './TextField'

type Props = Omit<TextFieldProps, 'type' | 'trailing'> & {
  /** Extra controls after show/hide (generate, copy…). */
  extra?: ReactNode
}

/** A password field with show/hide. Shown passwords use the mono font so 0/O and l/1 are distinct. */
export function PasswordField({ icon = <KeyRound />, extra, autoComplete, ...rest }: Props) {
  const [shown, setShown] = useState(false)
  return (
    <TextField
      {...rest}
      icon={icon}
      type={shown ? 'text' : 'password'}
      autoComplete={autoComplete ?? 'current-password'}
      spellCheck={false}
      autoCapitalize="off"
      autoCorrect="off"
      inputClassName={shown ? 'font-mono tracking-[0.5px]' : undefined}
      trailing={
        <>
          <IconButton
            size="sm"
            label={shown ? 'Hide password' : 'Show password'}
            aria-pressed={shown}
            onClick={() => setShown((s) => !s)}
          >
            {shown ? <EyeOff /> : <Eye />}
          </IconButton>
          {extra}
        </>
      }
    />
  )
}
