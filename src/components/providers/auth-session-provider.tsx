"use client";

import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import type { RoleCode } from "@/generated/prisma/enums";
import {
  isCanonicalPermissionCode,
  isCanonicalRole,
  type AuthSessionUser,
  type PermissionCode,
} from "@/modules/auth";

interface AuthSessionContextValue {
  user: AuthSessionUser | null;
}

const AuthSessionContext = createContext<AuthSessionContextValue>({ user: null });

export function AuthSessionProvider({
  user,
  children,
}: {
  user: AuthSessionUser;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ user }), [user]);
  return <AuthSessionContext.Provider value={value}>{children}</AuthSessionContext.Provider>;
}

export function useAuthSession(): AuthSessionUser | null {
  return useContext(AuthSessionContext).user;
}

export interface ClientAuthorizationHelpers {
  user: AuthSessionUser | null;
  roles: readonly RoleCode[];
  permissions: readonly PermissionCode[];
  hasPermission: (permission: PermissionCode) => boolean;
  hasAnyPermission: (permissions: readonly PermissionCode[]) => boolean;
  hasAllPermissions: (permissions: readonly PermissionCode[]) => boolean;
  hasRole: (role: RoleCode) => boolean;
}

/**
 * Exposes read-only DB-resolved roles and permissions from the verified server session.
 * Intended purely for UI visibility matching; authoritative enforcement happens on the server.
 */
export function useAuthorization(): ClientAuthorizationHelpers {
  const user = useAuthSession();

  const hasPermission = useCallback(
    (permission: PermissionCode): boolean => {
      if (!user || !isCanonicalPermissionCode(permission)) {
        return false;
      }
      return user.permissions.includes(permission);
    },
    [user],
  );

  const hasAnyPermission = useCallback(
    (permissions: readonly PermissionCode[]): boolean => {
      if (!user || permissions.length === 0) {
        return false;
      }
      return permissions.some((perm) => hasPermission(perm));
    },
    [user, hasPermission],
  );

  const hasAllPermissions = useCallback(
    (permissions: readonly PermissionCode[]): boolean => {
      if (!user || permissions.length === 0) {
        return false;
      }
      return permissions.every((perm) => hasPermission(perm));
    },
    [user, hasPermission],
  );

  const hasRole = useCallback(
    (role: RoleCode): boolean => {
      if (!user || !isCanonicalRole(role)) {
        return false;
      }
      return user.roles.includes(role);
    },
    [user],
  );

  return useMemo(
    () => ({
      user,
      roles: user?.roles ?? [],
      permissions: user?.permissions ?? [],
      hasPermission,
      hasAnyPermission,
      hasAllPermissions,
      hasRole,
    }),
    [user, hasPermission, hasAnyPermission, hasAllPermissions, hasRole],
  );
}
