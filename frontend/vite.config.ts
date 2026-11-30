import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { msw } from 'msw/vite'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const mockApi = env.VITE_API_MOCK !== 'false'

  return {
    plugins: [
      react(),
      tailwindcss(),
      // Serves /mockServiceWorker.js. Only needed when the API is mocked.
      ...(mockApi ? [msw({ mode: 'worker-only' })] : []),
    ],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      // Passkeys are tied to the hostname "localhost" (not 127.0.0.1). The port is free:
      // if 5173 is taken, Vite picks the next one.
      host: 'localhost',
      // Against the real backend, /api goes through this proxy, so the browser sees one origin
      // and the session cookie just works.
      proxy: mockApi
        ? undefined
        : { '/api': { target: env.API_PROXY_TARGET || 'http://localhost:3000' } },
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
      testTimeout: 30_000,
    },
  }
})
