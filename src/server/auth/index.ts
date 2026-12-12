import "server-only";

export {
  redactAuditMetadata,
  writeSecurityAuditLog,
  ZERO_AUDIT_ENTITY_ID,
  type DbClientLike,
  type SecurityAuditAction,
  type SecurityAuditInput,
} from "./audit";
export {
  changeUserPassword,
  loginWithPassword,
  requestPasswordReset,
  resetPasswordWithToken,
  type ForgotPasswordResult,
  type LoginResult,
} from "./auth-service";
export {
  buildSessionCookieOptions,
  clearSessionCookieOnResponse,
  getConfiguredSessionCookieName,
  readSessionCookieFromHeaders,
  setSessionCookieOnResponse,
} from "./cookies";
export { assertValidMutationOrigin, extractClientIp } from "./origin";
export { hashPassword, parsePasswordHash, verifyPassword, type PasswordHashParams } from "./password";
export { provisionInitialAdmin, type ProvisionInitialAdminInput, type ProvisionInitialAdminResult } from "./provision-admin";
export {
  assertActionNotRateLimited,
  assertLoginNotRateLimited,
  clearActionRateLimit,
  clearLoginRateLimitOnSuccess,
  consumeActionRateLimit,
  recordActionFailure,
  recordFailedLoginAttempt,
  type ActionRateLimitOptions,
  type RateLimitPolicy,
} from "./rate-limit";
export {
  cleanupExpiredAuthRecords,
  type AuthCleanupResult,
} from "./cleanup";
export { parseJsonBody, withNoStoreHeaders } from "./request";
export {
  createUserSession,
  DEFAULT_ACTIVITY_THROTTLE_MS,
  getCurrentAuthenticatedUser,
  revokeAllUserSessions,
  revokeSessionById,
  revokeSessionByToken,
  validateSessionToken,
  type AuthenticatedUser,
  type CreatedSessionResult,
} from "./session";
export {
  createRateLimitBucketKey,
  generateOpaqueToken,
  hashOpaqueToken,
  normalizeEmail,
  type GeneratedOpaqueToken,
} from "./tokens";
