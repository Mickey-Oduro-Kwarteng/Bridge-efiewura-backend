/** Whether the sidebar is collapsed to icons. Remembered on this device (a UI preference, not a secret). */
import { useSyncExternalStore } from 'react'
import { createStore } from '@/lib/store'

const KEY = 'efiewura:sidebar-collapsed'

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false // no storage (tests, private mode)
  }
}

export const sidebarStore = createStore({ collapsed: read() })

export function toggleSidebar() {
  const collapsed = !sidebarStore.get().collapsed
  sidebarStore.set({ collapsed })
  try {
    localStorage.setItem(KEY, collapsed ? '1' : '0')
  } catch {
    /* not remembered: fine */
  }
}

export const useSidebar = () => useSyncExternalStore(sidebarStore.subscribe, sidebarStore.get)
