/**
 * Master password rules. The password never reaches the server, so these can only be checked
 * here (backend README): 12+ characters, not containing the person's name or email, and not
 * built on common words.
 */

export type PasswordRule = 'length' | 'personal' | 'common'
export type PasswordCheck = { ok: boolean; failed: PasswordRule[]; messages: string[] }

const COMMON = [
  'password',
  'passw0rd',
  'qwerty',
  'azerty',
  'letmein',
  'welcome',
  'admin',
  'administrator',
  'iloveyou',
  'monkey',
  'dragon',
  'football',
  'baseball',
  'sunshine',
  'princess',
  'master',
  'shadow',
  'superman',
  'trustno1',
  'abc123',
  '123456',
  '12345678',
  '1234567890',
  '111111',
  '000000',
  'changeme',
  'secret',
  'default',
  'login',
  'bridge',
  'thebridge',
  'gatehouse',
  'vault',
  'ghana',
  'accra',
  'summer',
  'winter',
  'spring',
  'autumn',
  'january',
  'december',
  'company',
]

const RULE_MESSAGES: Record<PasswordRule, (min: number) => string> = {
  length: (min) => `Use at least ${min} characters.`,
  personal: () => "Don't use your name or email address.",
  common: () => 'Avoid common words like "password", "welcome" or "bridge".',
}

/** Pieces of the person's name and email that must not appear (3+ letters each). */
function personalParts(name: string, email: string): string[] {
  const local = email.split('@')[0] ?? ''
  return [...name.split(/\s+/), ...local.split(/[._+-]/), local]
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p.length >= 3)
}

export function checkMasterPassword(
  password: string,
  who: { name?: string; email?: string } = {},
  minLength = 12,
): PasswordCheck {
  const lower = password.toLowerCase()
  const failed: PasswordRule[] = []
  if ([...password].length < minLength) failed.push('length')
  if (personalParts(who.name ?? '', who.email ?? '').some((p) => lower.includes(p)))
    failed.push('personal')
  // Common words only count when they make up most of the password.
  const stripped = COMMON.reduce((s, w) => s.split(w).join(''), lower).replace(/[^a-z]/g, '')
  const letters = lower.replace(/[^a-z]/g, '')
  if (letters.length > 0 && stripped.length < letters.length / 2) failed.push('common')
  return {
    ok: failed.length === 0,
    failed,
    messages: failed.map((r) => RULE_MESSAGES[r](minLength)),
  }
}

/** 0 (weak) to 4 (strong), a rough guide for a meter. Rules above decide what's allowed. */
export function passwordStrength(password: string): 0 | 1 | 2 | 3 | 4 {
  if (!password) return 0
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length
  const unique = new Set(password).size
  const score = Math.min(password.length / 4, 6) + classes + Math.min(unique / 4, 3) - 3
  return Math.max(0, Math.min(4, Math.floor(score / 2))) as 0 | 1 | 2 | 3 | 4
}
