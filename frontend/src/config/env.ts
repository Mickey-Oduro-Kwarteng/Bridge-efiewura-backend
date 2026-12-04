/** Build-time switches. See .env.example. */
export const env = {
  /** The API is mocked in the browser (MSW) instead of calling the backend. */
  mockApi: import.meta.env.VITE_API_MOCK !== 'false',
  /** Every backend route lives under this path. */
  apiBase: '/api/v1',
}
