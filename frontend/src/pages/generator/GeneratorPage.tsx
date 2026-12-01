/**
 * /generator: the password is the hero; options sit below as rows. Uses the system's secure
 * random source (lib/generator). Settings are remembered on this device; passwords never are.
 */
import { useState } from 'react'
import { Copy, Plus, RefreshCw } from 'lucide-react'
import { Link } from 'react-router'
import { copyToClipboard } from '@/features/clipboard/copy'
import { LENGTH, loadGeneratorOptions, saveGeneratorOptions } from '@/features/generator/options'
import { PageHeader } from '@/layouts'
import { generatePassword, type GeneratorOptions } from '@/lib/generator'
import { passwordStrength } from '@/lib/master-password'
import { paths } from '@/router/paths'
import { Button, buttonClass, displayScore, Slider, StrengthMeter, Toggle } from '@/ui'
import { GeneratedPassword } from './GeneratedPassword'

type SetKey = 'uppercase' | 'lowercase' | 'digits' | 'symbols'
const SETS: [SetKey | 'avoidAmbiguous', string, string][] = [
  ['uppercase', 'Capital letters', 'A–Z'],
  ['lowercase', 'Small letters', 'a–z'],
  ['digits', 'Numbers', '0–9'],
  ['symbols', 'Symbols', '! @ # $ %'],
  ['avoidAmbiguous', 'Avoid look-alikes', 'No 0 O 1 l I'],
]

export default function GeneratorPage() {
  const [opts, setOpts] = useState<GeneratorOptions>(loadGeneratorOptions)
  const [password, setPassword] = useState(() => generatePassword(opts))

  function change(patch: Partial<GeneratorOptions>) {
    const next = { ...opts, ...patch }
    setOpts(next)
    saveGeneratorOptions(next)
    setPassword(generatePassword(next))
  }

  const setsOn = (['uppercase', 'lowercase', 'digits', 'symbols'] as SetKey[]).filter(
    (k) => opts[k],
  )
  const score = displayScore(passwordStrength(password), true)

  return (
    <>
      <PageHeader
        title="Password generator"
        subtitle="Make one, copy it, or save it to your vault."
      />
      <div className="grid justify-items-center gap-[18px] px-5 pt-[18px] pb-[26px] text-center md:gap-[22px] md:px-8 md:pt-10 md:pb-[34px]">
        <GeneratedPassword value={password} />
        <StrengthMeter score={score} />
        <div className="flex flex-wrap justify-center gap-2.5">
          <Button size="lg" onClick={() => copyToClipboard(password, 'Password')}>
            <Copy />
            Copy
          </Button>
          <Button variant="secondary" size="lg" onClick={() => setPassword(generatePassword(opts))}>
            <RefreshCw />
            New one
          </Button>
          <Link
            to={paths.vaultAdd}
            state={{ password }}
            className={buttonClass({ variant: 'secondary', size: 'lg' })}
          >
            <Plus />
            Save as a password
          </Link>
        </div>
      </div>
      <div className="border-line grid gap-x-12 border-t px-5 pb-10 md:grid-cols-2 md:px-8">
        <Slider
          className="border-line border-b py-4 md:col-span-2"
          label="Length"
          min={LENGTH.min}
          max={LENGTH.max}
          value={opts.length}
          onChange={(length) => change({ length })}
        />
        {SETS.map(([key, label, sample]) => {
          const isLastSet = key !== 'avoidAmbiguous' && setsOn.length === 1 && opts[key]
          return (
            <div
              key={key}
              className="border-line flex items-center justify-between gap-4 border-b py-4 text-[14.5px] font-medium"
            >
              <span id={`gen-${key}`}>
                {label}
                <small className="text-muted mt-0.5 block text-[12.5px] font-normal">
                  {isLastSet ? 'Keep at least one kind of character' : sample}
                </small>
              </span>
              <Toggle
                checked={opts[key]}
                aria-labelledby={`gen-${key}`}
                disabled={isLastSet}
                onChange={(on) => change({ [key]: on })}
              />
            </div>
          )
        })}
      </div>
    </>
  )
}
