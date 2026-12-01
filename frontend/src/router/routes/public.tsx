/** Public pages (sign in, sign up, recovery) and Face ID set-up, all in the sign-in layout. */
import type { RouteObject } from 'react-router'
import { AuthLayout } from '@/layouts'
import { AuthPlaceholder } from '@/pages/Placeholder'
import SetupDevicePage from '@/pages/setup-device/SetupDevicePage'
import SignInPage from '@/pages/sign-in/SignInPage'
import ConfirmPage from '@/pages/sign-up/ConfirmPage'
import SignUpPage from '@/pages/sign-up/SignUpPage'
import { PublicOnly, RequireEnrolling } from '../guards'
import { paths } from '../paths'

const p = (title: string, does: string, flows: string[], phase: number) => (
  <AuthPlaceholder title={title} does={does} flows={flows} phase={phase} />
)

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
          {
            path: paths.recover,
            element: p(
              'Recover your account',
              'Choose: forgot password (Face ID) / lost device / lost both.',
              [],
              4,
            ),
          },
          {
            path: paths.recoverFaceId,
            element: p(
              'Forgot password',
              'Face ID opens the vault backup, then a new master password.',
              ['verifyWithFaceId()', 'r.setNewPassword()'],
              4,
            ),
          },
          {
            path: paths.recoverDevice,
            element: p(
              'Lost device',
              'Without ?token=: ask for email. With it: email + master password, then Face ID set-up.',
              ['startDeviceRecovery()', 'verifyDeviceRecovery()'],
              4,
            ),
          },
          {
            path: paths.recoverFull,
            element: p(
              'Lost password and every device',
              'Ask for email; file the request; wait for an admin; set a new password.',
              [
                'startFullRecovery()',
                'submitFullRecovery()',
                'pendingFullRecovery()',
                'checkFullRecovery()',
                'completeFullRecovery()',
              ],
              4,
            ),
          },
          {
            path: paths.notMe,
            element: p(
              "This wasn't me",
              'From a security email (?token=). Signs the account out everywhere and tells IT.',
              ['reportNotMe()'],
              4,
            ),
          },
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
