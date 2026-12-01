/** Public pages (sign in, sign up, recovery), Face ID set-up and "This wasn't me", all in the sign-in layout. */
import type { RouteObject } from 'react-router'
import { AuthLayout } from '@/layouts'
import NotMePage from '@/pages/not-me/NotMePage'
import RecoverFullPage from '@/pages/recover/full/RecoverFullPage'
import RecoverDevicePage from '@/pages/recover/RecoverDevicePage'
import RecoverFaceIdPage from '@/pages/recover/RecoverFaceIdPage'
import RecoverPage from '@/pages/recover/RecoverPage'
import SetupDevicePage from '@/pages/setup-device/SetupDevicePage'
import SignInPage from '@/pages/sign-in/SignInPage'
import ConfirmPage from '@/pages/sign-up/ConfirmPage'
import SignUpPage from '@/pages/sign-up/SignUpPage'
import { PublicOnly, RequireEnrolling } from '../guards'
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
          { path: paths.recover, element: <RecoverPage /> },
          { path: paths.recoverFaceId, element: <RecoverFaceIdPage /> },
          { path: paths.recoverDevice, element: <RecoverDevicePage /> },
          { path: paths.recoverFull, element: <RecoverFullPage /> },
        ],
      },
    ],
  },
  {
    element: <RequireEnrolling />,
    children: [
      {
        element: <AuthLayout />,
        children: [{ path: paths.setupDevice, element: <SetupDevicePage /> }],
      },
    ],
  },
]

// From a security email: must work whether or not this browser is signed in, and even in an
// in-app browser that can't do passkeys (so it isn't behind PasskeyGate).
export const notMeRoute: RouteObject = {
  element: <AuthLayout />,
  children: [{ path: paths.notMe, element: <NotMePage /> }],
}
