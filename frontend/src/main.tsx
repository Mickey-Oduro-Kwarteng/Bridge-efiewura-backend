import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { Overlays } from '@/app/Overlays'
import '@/config/env' // warns about a mock-passkey + real-API mix
import { router } from '@/router/routes'
import { startIdleWatch } from '@/session/idle'
import { bootstrap } from '@/session/session'
import './styles/index.css'

async function start() {
  // Written out (not env.mockApi) so the build can drop the whole mock when it's off.
  if (import.meta.env.VITE_API_MOCK !== 'false') {
    const { startMockApi } = await import('@/mocks/browser')
    await startMockApi()
  }
  startIdleWatch()
  void bootstrap()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <RouterProvider router={router} />
      <Overlays />
    </StrictMode>,
  )
}

void start()
