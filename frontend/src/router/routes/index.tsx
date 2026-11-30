/** The app's routes. Guards are final; pages are filled in phase by phase. */
import { lazy, Suspense } from 'react'
import { createBrowserRouter, type RouteObject } from 'react-router'
import { AuthLayout } from '@/layouts'
import { AuthPlaceholder } from '@/pages/Placeholder'
import { LoadingState } from '@/ui'
import { HomeRedirect } from '../guards'
import { paths } from '../paths'
import { appRoutes } from './app'
import { publicRoutes } from './public'

// Development only: a gallery of every building block. Not in production builds.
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
    ]
  : []

export const router = createBrowserRouter([
  { path: paths.root, element: <HomeRedirect /> },
  ...publicRoutes,
  ...appRoutes,
  ...devRoutes,
  {
    element: <AuthLayout />,
    children: [
      {
        path: '*',
        element: (
          <AuthPlaceholder
            title="Page not found"
            does="This page doesn't exist."
            flows={[]}
            phase={6}
          />
        ),
      },
    ],
  },
])
