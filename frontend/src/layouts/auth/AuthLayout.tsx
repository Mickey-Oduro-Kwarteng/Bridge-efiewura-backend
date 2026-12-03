/**
 * Sign-in, sign-up and recovery pages: one centred, wide card over the logo artwork.
 * Designed not to scroll on desktop or phone. On a phone there is no card: content runs full width.
 */
import type { ReactNode } from 'react'
import { LockKeyhole } from 'lucide-react'
import { Outlet } from 'react-router'
import { Logo } from '@/brand'
import { AuthBackdrop } from './AuthBackdrop'

export function AuthLayout({ children }: { children?: ReactNode }) {
  return (
    <div className="relative grid h-dvh overflow-x-hidden overflow-y-auto bg-[radial-gradient(70%_60%_at_50%_40%,#FFFFFF_0%,#EEF1FA_60%,#E2E7F4_100%)] md:place-items-center md:p-6">
      <AuthBackdrop />
      <div className="relative z-10 flex w-full flex-col pt-[max(50px,env(safe-area-inset-top))] pb-4 md:w-auto md:items-center md:gap-4 md:p-0">
        <Logo className="px-[22px] pb-[18px] md:p-0" />
        {children ?? <Outlet />}
        <p className="text-muted flex items-center gap-2 px-[22px] pt-4 text-[12.5px] md:p-0">
          <LockKeyhole aria-hidden="true" className="size-[15px]" />
          Encrypted on your device · Bridge Blueprint Solutions
        </p>
      </div>
    </div>
  )
}
