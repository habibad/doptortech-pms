import "server-only";

export {
  getAuthEnv,
  getDatabaseUrl,
  getPublicEnv,
  getServerEnv,
  isDatabaseConfigured,
  requireDatabaseUrl,
  validateEnv,
  type AuthEnv,
  type PublicEnv,
  type ServerEnv,
} from "./env";
