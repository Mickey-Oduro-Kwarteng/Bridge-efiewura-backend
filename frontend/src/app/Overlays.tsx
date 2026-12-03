/** Things drawn over every page, mounted once: toasts, "Confirm it's you", the mock Face ID sheet. */
import { lazy, Suspense } from 'react'
import { StepUpHost } from '@/features/step-up/StepUpHost'
import { Toaster } from '@/ui'

// Mock mode only: a real-passkey build never downloads this.
const FaceIdSheetHost =
  // Written out (not env.passkey) so a real-passkey build drops it entirely.
  import.meta.env.VITE_PASSKEY !== 'real'
    ? lazy(() => import('@/features/mock-faceid/FaceIdSheetHost'))
    : null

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
