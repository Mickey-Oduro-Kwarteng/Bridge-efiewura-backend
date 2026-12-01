/** The app's routes. */
import { lazy, Suspense } from 'react'
import { createBrowserRouter, type RouteObject } from 'react-router'
import { AuthLayout } from '@/layouts'
import NotFoundPage from '@/pages/errors/NotFoundPage'
import UnsupportedPage from '@/pages/errors/UnsupportedPage'
import { LoadingState } from '@/ui'
import { HomeRedirect, PasskeyGate } from '../guards'
import { paths } from '../paths'
import { appRoutes } from './app'
import { notMeRoute, publicRoutes } from './public'

// Development only: the building-block gallery, and a preview of the "unsupported browser" page.
const UiGallery = import.meta.env.DEV ? lazy(() => import('@/pages/dev/UiGallery')) : null
const devRoutes: RouteObject[] = UiGallery
  ? [
      {
        path: '/dev/ui',
        element: (
          <Suspense fallback={<LoadingState fullScreen />}>
            <UiGallery />
          </Suspense>
        ),
      },
      {
        path: '/dev/unsupported',
        element: (
          <AuthLayout>
            <UnsupportedPage />
          </AuthLayout>
        ),
      },
    ]
  : []

export const router = createBrowserRouter([
  {
    element: <PasskeyGate />,
    children: [{ path: paths.root, element: <HomeRedirect /> }, ...publicRoutes, ...appRoutes],
  },
  notMeRoute,
  ...devRoutes,
  { element: <AuthLayout />, children: [{ path: '*', element: <NotFoundPage /> }] },
])
