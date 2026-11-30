/** Build-time switches. See .env.example. */
export const env = {
  /** The API is mocked in the browser (MSW) instead of calling the backend. */
  mockApi: import.meta.env.VITE_API_MOCK !== 'false',
  /** 'mock' simulates Face ID; 'real' uses this device's passkeys. */
  passkey: (import.meta.env.VITE_PASSKEY === 'real' ? 'real' : 'mock') as 'mock' | 'real',
  /** Every backend route lives under this path. */
  apiBase: '/api/v1',
}

if (!env.mockApi && env.passkey === 'mock') {
  console.warn(
    '[gatehouse] VITE_PASSKEY=mock only works with the mocked API. Set VITE_PASSKEY=real to use the real backend.',
  )
}
