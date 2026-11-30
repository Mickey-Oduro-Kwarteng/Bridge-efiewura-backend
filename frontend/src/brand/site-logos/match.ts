/** Works out which logo a vault item shows, from its URL and title. Pure: no network. */
import { INTERNAL_DOMAINS, INTERNAL_SUFFIXES, SITE_LOGOS, type BrandIcon } from './registry'

export type Tone = 0 | 1 | 2 | 3

export type SiteMatch =
  | { kind: 'brand'; icon: BrandIcon }
  | { kind: 'internal' }
  | { kind: 'wifi'; tone: Tone }
  | { kind: 'letter'; letter: string; tone: Tone }

/** "https://www.GitHub.com/login" -> "github.com". Accepts bare hosts ("figma.com"). */
export function hostOf(url: string | null | undefined): string | null {
  const raw = url?.trim()
  if (!raw) return null
  try {
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`
    const host = new URL(withScheme).hostname.toLowerCase().replace(/^www\./, '')
    return host || null
  } catch {
    return null
  }
}

const matches = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`)

/** A stable colour for a letter tile, so an item keeps its colour between visits. */
function toneOf(text: string): Tone {
  let h = 0
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return (h % 4) as Tone
}

export function matchSite(url: string | null | undefined, title: string): SiteMatch {
  const host = hostOf(url)
  if (host) {
    const brand = SITE_LOGOS.find((s) => s.domains.some((d) => matches(host, d)))
    if (brand) return { kind: 'brand', icon: brand.icon }
    if (
      INTERNAL_DOMAINS.some((d) => matches(host, d)) ||
      INTERNAL_SUFFIXES.some((s) => host.endsWith(s))
    ) {
      return { kind: 'internal' }
    }
  }
  const name = title.trim()
  const tone = toneOf(name.toLowerCase())
  if (/\bwi-?fi\b/i.test(name)) return { kind: 'wifi', tone }
  const letter = (name.match(/[\p{L}\p{N}]/u)?.[0] ?? host?.[0] ?? '?').toUpperCase()
  return { kind: 'letter', letter, tone }
}
