import "server-only";

export {
  getAuthEnv,
  getDatabaseUrl,
  getPublicEnv,
  getServerEnv,
  getSmtpEnv,
  isDatabaseConfigured,
  requireDatabaseUrl,
  validateEnv,
  type AuthEnv,
  type PublicEnv,
  type ServerEnv,
  type SmtpEnv,
} from "./env";
