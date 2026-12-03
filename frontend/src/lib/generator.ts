/** Password generator for vault items. Uses crypto.getRandomValues with rejection sampling (no bias). */

export type GeneratorOptions = {
  length: number
  lowercase: boolean
  uppercase: boolean
  digits: boolean
  symbols: boolean
  /** Leave out characters that look alike (0/O, 1/l/I). */
  avoidAmbiguous: boolean
}

export const DEFAULT_GENERATOR: GeneratorOptions = {
  length: 20,
  lowercase: true,
  uppercase: true,
  digits: true,
  symbols: true,
  avoidAmbiguous: true,
}

const SETS = {
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?/',
}
const AMBIGUOUS = /[0O1lI|]/g

function randomIndex(max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max
  const buf = new Uint32Array(1)
  for (;;) {
    crypto.getRandomValues(buf)
    if (buf[0] < limit) return buf[0] % max
  }
}

export function generatePassword(opts: GeneratorOptions = DEFAULT_GENERATOR): string {
  const groups = (Object.keys(SETS) as (keyof typeof SETS)[])
    .filter((k) => opts[k])
    .map((k) => (opts.avoidAmbiguous ? SETS[k].replace(AMBIGUOUS, '') : SETS[k]))
  if (!groups.length) throw new Error('Pick at least one kind of character')
  const length = Math.max(opts.length, groups.length)
  const all = groups.join('')
  // One from each chosen group, the rest from all of them, then shuffle.
  const chars = groups.map((g) => g[randomIndex(g.length)])
  while (chars.length < length) chars.push(all[randomIndex(all.length)])
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}
