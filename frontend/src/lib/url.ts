/**
 * Website links from vault items. A saved "website" is just text someone typed, so only http(s)
 * links are ever opened: never `javascript:`, `data:` or anything else.
 */

/** "figma.com" -> "https://figma.com"; returns null for anything that isn't a web address. */
export function safeHref(url: string | null | undefined): string | null {
  const raw = url?.trim()
  if (!raw) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`
  try {
    const u = new URL(withScheme)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    if (!u.hostname || /\s/.test(raw)) return null
    return u.href
  } catch {
    return null
  }
}

/** "https://www.figma.com/files" -> "figma.com/files": shorter, for display. */
export function displayUrl(url: string): string {
  return url
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/$/, '')
}
