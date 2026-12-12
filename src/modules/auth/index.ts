export {
  CANONICAL_ROLES,
  isCanonicalPermissionCode,
  isCanonicalRole,
  PERMISSION_CODES,
  type PermissionCode,
} from "./constants/rbac.constants";

export {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  strongPasswordSchema,
  type ChangePasswordInput,
  type ForgotPasswordInput,
  type LoginInput,
  type ResetPasswordInput,
} from "./validators/auth.validators";

export type { AuthSessionUser } from "./types/auth.types";

export const AUTH_MODULE = {
  id: "auth",
  name: "Authentication & Session Management",
  status: "stage_b",
} as const;
