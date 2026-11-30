/** Things drawn over every page, mounted once: toasts, "Confirm it's you", the mock Face ID sheet. */
import { lazy, Suspense } from 'react'
import { env } from '@/config/env'
import { StepUpHost } from '@/features/step-up/StepUpHost'
import { Toaster } from '@/ui'

// Mock mode only: a real-passkey build never downloads this.
const FaceIdSheetHost =
  env.passkey === 'mock' ? lazy(() => import('@/features/mock-faceid/FaceIdSheetHost')) : null

export function Overlays() {
  return (
    <>
      <Toaster />
      <StepUpHost />
      {FaceIdSheetHost && (
        <Suspense fallback={null}>
          <FaceIdSheetHost />
        </Suspense>
      )}
    </>
  )
}
