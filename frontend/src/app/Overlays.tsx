/** Things drawn over every page, mounted once: toasts and "Confirm it's you". */
import { StepUpHost } from '@/features/step-up/StepUpHost'
import { Toaster } from '@/ui'

export function Overlays() {
  return (
    <>
      <Toaster />
      <StepUpHost />
    </>
  )
}
