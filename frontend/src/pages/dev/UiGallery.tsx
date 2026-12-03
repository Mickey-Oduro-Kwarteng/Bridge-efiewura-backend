/** /dev/ui (development builds only): every building block, for review. */
import { Logo } from '@/brand'
import { DevSignIn } from './DevSignIn'
import { BrandSection } from './sections/BrandSection'
import { ButtonsSection } from './sections/ButtonsSection'
import { ControlsSection } from './sections/ControlsSection'
import { FeedbackSection } from './sections/FeedbackSection'
import { FieldsSection } from './sections/FieldsSection'

export default function UiGallery() {
  return (
    <div className="bg-canvas h-dvh overflow-y-auto md:p-6">
      <div className="md:rounded-sheet md:shadow-panel mx-auto max-w-[1100px] bg-white px-5 pt-8 pb-24 md:px-8">
        <header className="mb-4 flex flex-wrap items-center gap-4">
          <Logo />
          <div className="ml-auto text-right">
            <h1 className="font-display text-2xl font-extrabold tracking-[-0.5px]">
              Building blocks
            </h1>
            <p className="text-muted text-[13px]">Phase 1 review · development builds only</p>
          </div>
        </header>
        <DevSignIn />
        <BrandSection />
        <ButtonsSection />
        <FieldsSection />
        <ControlsSection />
        <FeedbackSection />
      </div>
    </div>
  )
}
