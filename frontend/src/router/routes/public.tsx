/** Public pages (sign in, sign up, recovery) and "This wasn't me", all in the sign-in layout. */
import type { RouteObject } from 'react-router'
import { AuthLayout } from '@/layouts'
import NotMePage from '@/pages/not-me/NotMePage'
import RecoverFullPage from '@/pages/recover/full/RecoverFullPage'
import SignInPage from '@/pages/sign-in/SignInPage'
import ConfirmPage from '@/pages/sign-up/ConfirmPage'
import SignUpPage from '@/pages/sign-up/SignUpPage'
import { PublicOnly } from '../guards'
import { paths } from '../paths'

export const publicRoutes: RouteObject[] = [
  {
    element: <PublicOnly />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: paths.signIn, element: <SignInPage /> },
          { path: paths.signUp, element: <SignUpPage /> },
          { path: paths.signUpConfirm, element: <ConfirmPage /> },
          { path: paths.recover, element: <RecoverFullPage /> },
          { path: paths.recoverFull, element: <RecoverFullPage /> },
        ],
      },
    ],
  },
]

// From a security email: must work whether or not this browser is signed in.
export const notMeRoute: RouteObject = {
  element: <AuthLayout />,
  children: [{ path: paths.notMe, element: <NotMePage /> }],
}
