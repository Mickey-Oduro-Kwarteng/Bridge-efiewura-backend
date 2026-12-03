// Models (the M in MVC): one file per database table.
// Nothing here can open a vault or replay a login in readable form:
// - auth_hash is an Argon2id hash of a proof the browser derived from the master password
// - wrapped_* keys are the vault key encrypted in the browser
// - vault_item.encrypted_data is AES-256-GCM ciphertext made in the browser
// - every token (session, email, recovery) is stored as a SHA-256 hash
import { ACTIVITY_EVENTS, ActivityEvent, AuditLog } from './audit-log.model';
import { EmailToken } from './email-token.model';
import { MailSend } from './mail-send.model';
import { OtpCode } from './otp-code.model';
import { RecoveryRequest } from './recovery-request.model';
import { Session } from './session.model';
import { Setting } from './setting.model';
import { User } from './user.model';
import { purgeAfter, TRASH_DAYS, VaultItem } from './vault-item.model';

export * from './types';
export { ACTIVITY_EVENTS, ActivityEvent, purgeAfter, TRASH_DAYS };
export { AuditLog, EmailToken, MailSend, OtpCode, RecoveryRequest, Session, Setting, User, VaultItem };

export const ENTITIES = [User, Session, OtpCode, VaultItem, EmailToken, RecoveryRequest, AuditLog, MailSend, Setting];
