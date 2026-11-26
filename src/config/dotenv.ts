import { existsSync, readFileSync } from 'fs';

/** Minimal .env loader (no extra dependency). Real environment variables win. */
export function loadDotEnv(path = '.env') {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    const value = m[2].replace(/^"(.*)"$/, '$1').replace(/\\n/g, '\n');
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}
