/** Public pages (sign in, sign up, recovery) and Face ID set-up, all in the sign-in layout. */
import type { RouteObject } from 'react-router'
import { AuthLayout } from '@/layouts'
import { AuthPlaceholder } from '@/pages/Placeholder'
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
          {
            path: paths.signIn,
            element: p(
              'Sign in',
              'Email and master password, then Face ID. Also re-opens a locked vault.',
              ['signInPassword()', 'step.completeWithPasskey()'],
              2,
            ),
          },
          {
            path: paths.signUp,
            element: p(
              'Create your vault',
              'Name and work email; then "check your email".',
              ['startSignup()'],
              2,
            ),
          },
          {
            path: paths.signUpConfirm,
            element: p(
              'Create master password',
              'Opened from the email link (?token=). Then Face ID set-up.',
              ['checkSignupLink()', 'checkMasterPassword()', 'createAccount()'],
              2,
            ),
          },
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
        children: [
          {
            path: paths.setupDevice,
            element: p(
              'Set up Face ID',
              'Name this device and register its passkey. Then the vault opens.',
              ['suggestDeviceName()', 'finishSignup() / finishDeviceRecovery()'],
              2,
            ),
          },
        ],
      },
    ],
  },
]
