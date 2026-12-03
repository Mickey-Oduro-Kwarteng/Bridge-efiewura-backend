/**
 * Signed-in pages: the blue docked sidebar, and one white sheet framed by the same blue.
 * On a phone: no sidebar, the sheet is the whole screen, and the blue bottom bar takes over.
 */
import type { ReactNode } from 'react'
import { Outlet } from 'react-router'
import { VaultSync } from '@/features/vault/VaultSync'
import { Sidebar } from './sidebar/Sidebar'
import { TabBar } from './TabBar'

export function AppShell({ children }: { children?: ReactNode }) {
  return (
    <div className="md:from-brand-mid md:via-brand md:to-brand-deep flex h-dvh bg-white md:bg-linear-to-b md:via-55%">
      <a
        href="#content"
        className="rounded-control text-brand sr-only z-50 bg-white px-4 py-2 font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <VaultSync />
      <Sidebar />
      <main className="flex min-w-0 flex-1 md:py-3 md:pr-3">
        <div
          id="content"
          tabIndex={-1}
          className="md:rounded-sheet md:shadow-sheet relative min-w-0 flex-1 overflow-auto bg-white pb-[calc(110px+env(safe-area-inset-bottom))] outline-none md:pb-0"
        >
          {children ?? <Outlet />}
        </div>
      </main>
      <TabBar />
    </div>
  )
}
