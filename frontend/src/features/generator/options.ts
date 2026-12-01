/**
 * The generator's settings (length, character sets), remembered on this device so the
 * suggestions on the add/edit form match what the person chose. Settings only; never passwords.
 */
import { DEFAULT_GENERATOR, type GeneratorOptions } from '@/lib/generator'

const KEY = 'efiewura:generator'
export const LENGTH = { min: 8, max: 64 }

export function loadGeneratorOptions(): GeneratorOptions {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<GeneratorOptions> | null
    if (!raw) return DEFAULT_GENERATOR
    const o = { ...DEFAULT_GENERATOR, ...raw }
    const anySet = o.lowercase || o.uppercase || o.digits || o.symbols
    const length = Math.min(
      LENGTH.max,
      Math.max(LENGTH.min, Number(o.length) || DEFAULT_GENERATOR.length),
    )
    return anySet ? { ...o, length } : DEFAULT_GENERATOR
  } catch {
    return DEFAULT_GENERATOR
  }
}

export function saveGeneratorOptions(o: GeneratorOptions) {
  try {
    localStorage.setItem(KEY, JSON.stringify(o))
  } catch {
    /* not remembered: fine */
  }
}
