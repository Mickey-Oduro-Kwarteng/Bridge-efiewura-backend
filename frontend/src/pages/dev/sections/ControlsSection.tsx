import { useState } from 'react'
import { StrengthMeter, StrengthRing, Slider, Toggle, type Score } from '@/ui'
import { Section } from '../Section'

export function ControlsSection() {
  const [symbols, setSymbols] = useState(true)
  const [ambiguous, setAmbiguous] = useState(false)
  const [length, setLength] = useState(20)
  const scores: Score[] = [0, 1, 2, 3, 4]
  return (
    <Section title="Controls" note="Switches, the length slider, and the strength meter and ring.">
      <div className="grid max-w-[520px] gap-0">
        <label className="border-line flex items-center justify-between gap-4 border-b py-4 text-[14.5px] font-medium">
          <span>
            Symbols
            <small className="text-muted mt-0.5 block text-[12.5px] font-normal">
              ! @ # $ % & *
            </small>
          </span>
          <Toggle checked={symbols} onChange={setSymbols} label="Symbols" />
        </label>
        <label className="border-line flex items-center justify-between gap-4 border-b py-4 text-[14.5px] font-medium">
          Avoid look-alike characters
          <Toggle checked={ambiguous} onChange={setAmbiguous} label="Avoid look-alike characters" />
        </label>
        <Slider
          className="py-4"
          label="Length"
          hint="Longer is stronger."
          min={8}
          max={64}
          value={length}
          onChange={setLength}
        />
      </div>
      <div className="grid gap-2.5">
        {scores.map((s) => (
          <StrengthMeter key={s} score={s} />
        ))}
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <StrengthRing score={4}>Long and random. Nothing to do.</StrengthRing>
        <StrengthRing score={1}>Easy to guess. Change it on the website, then here.</StrengthRing>
        <StrengthRing score={3} title="Strong, but reused" color="var(--color-bad)">
          The same password is used for another login.
        </StrengthRing>
      </div>
    </Section>
  )
}
