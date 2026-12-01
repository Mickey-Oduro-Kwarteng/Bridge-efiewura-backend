/** "Mozilla/5.0 (Windows NT 10.0…) … Chrome/131…" -> "Chrome on Windows". Rough, for labels only. */
export type BrowserInfo = { label: string; browser: string; os: string; mobile: boolean }

export function describeUserAgent(ua: string | null | undefined): BrowserInfo {
  const s = ua ?? ''
  const os = /iPhone/.test(s)
    ? 'iPhone'
    : /iPad/.test(s)
      ? 'iPad'
      : /Android/.test(s)
        ? 'Android'
        : /Windows/.test(s)
          ? 'Windows'
          : /Mac OS X|Macintosh/.test(s)
            ? 'Mac'
            : /Linux/.test(s)
              ? 'Linux'
              : ''
  const browser = /Edg\//.test(s)
    ? 'Edge'
    : /OPR\//.test(s)
      ? 'Opera'
      : /Firefox\//.test(s)
        ? 'Firefox'
        : /Chrome\//.test(s)
          ? 'Chrome'
          : /Safari\//.test(s)
            ? 'Safari'
            : ''
  const label = browser && os ? `${browser} on ${os}` : browser || os || 'Unknown browser'
  return { label, browser: browser || 'Browser', os, mobile: /Mobile|iPhone|Android/.test(s) }
}
