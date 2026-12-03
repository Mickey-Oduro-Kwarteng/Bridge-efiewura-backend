// Value types used by the models.
export type Role = 'staff' | 'admin';
/** partial: password checked, waiting for the emailed code. full: signed in. */
export type SessionStage = 'partial' | 'full';
export type EmailTokenPurpose = 'signup' | 'full_recovery' | 'not_me';
/** What an emailed one-time code is for. */
export type OtpPurpose = 'signin' | 'step_up';
/** Only 'full' is created now; 'passkey' and 'device' rows are history from before codes replaced Face ID. */
export type RecoveryType = 'passkey' | 'device' | 'full';
export type RecoveryStatus = 'started' | 'pending_approval' | 'approved' | 'rejected' | 'completed' | 'expired';
export type MailKind = 'signup' | 'recovery_link' | 'security_alert' | 'it_alert' | 'admin_notice' | 'otp';

export interface KdfParams {
  algorithm: 'argon2id';
  memoryKiB: number;
  iterations: number;
  parallelism: number;
}
