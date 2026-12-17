"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { ROLE_PREVIEW_CONFIG, type RoleCapability } from "@/config/navigation";
import type { RoleCode } from "@/generated/prisma/enums";
import { useAuthSession } from "@/components/providers/auth-session-provider";

const ROLE_STORAGE_KEY = "doptortech_pms_preview_role";
const roleListeners = new Set<() => void>();

/**
 * Role Preview is permanently disabled in production builds (`NODE_ENV === "production"`).
 * Even if `localStorage` is manipulated by a client, production mode ignores preview state.
 */
export function isRolePreviewAllowedInEnvironment(): boolean {
  return process.env.NODE_ENV !== "production";
}

function subscribeRole(listener: () => void): () => void {
  if (!isRolePreviewAllowedInEnvironment()) {
    return () => {};
  }
  roleListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === ROLE_STORAGE_KEY) {
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    roleListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getRoleSnapshot(): RoleCode | null {
  if (!isRolePreviewAllowedInEnvironment()) {
    return null;
  }
  try {
    const saved = window.localStorage.getItem(ROLE_STORAGE_KEY) as RoleCode | null;
    if (saved && saved in ROLE_PREVIEW_CONFIG) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function getRoleServerSnapshot(): RoleCode | null {
  return null;
}

interface RolePreviewContextValue {
  role: RoleCode;
  isPreviewActive: boolean;
  canPreviewRoles: boolean;
  setRole: (role: RoleCode) => void;
  resetRole: () => void;
  capabilities: RoleCapability;
}

const RolePreviewContext = createContext<RolePreviewContextValue | null>(null);

export function RolePreviewProvider({ children }: { children: ReactNode }) {
  const authUser = useAuthSession();
  const canPreviewRoles = isRolePreviewAllowedInEnvironment();
  const storedRole = useSyncExternalStore(subscribeRole, getRoleSnapshot, getRoleServerSnapshot);

  const effectivePrimaryRole: RoleCode = authUser?.roles[0] ?? "DEVELOPER";
  const isPreviewActive = canPreviewRoles && storedRole !== null;
  const role: RoleCode = isPreviewActive ? storedRole : effectivePrimaryRole;

  const setRole = useCallback(
    (nextRole: RoleCode) => {
      if (!canPreviewRoles) {
        return;
      }
      try {
        window.localStorage.setItem(ROLE_STORAGE_KEY, nextRole);
      } catch {
        // Ignore storage errors
      }
      for (const listener of roleListeners) {
        listener();
      }
    },
    [canPreviewRoles],
  );

  const resetRole = useCallback(() => {
    try {
      window.localStorage.removeItem(ROLE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    for (const listener of roleListeners) {
      listener();
    }
  }, []);

  const value = useMemo<RolePreviewContextValue>(() => {
    const capabilities = ROLE_PREVIEW_CONFIG[role] ?? ROLE_PREVIEW_CONFIG.DEVELOPER;
    return {
      role,
      isPreviewActive,
      canPreviewRoles,
      setRole,
      resetRole,
      capabilities,
    };
  }, [role, isPreviewActive, canPreviewRoles, setRole, resetRole]);

  return <RolePreviewContext.Provider value={value}>{children}</RolePreviewContext.Provider>;
}

export function useRolePreview(): RolePreviewContextValue {
  const context = useContext(RolePreviewContext);
  if (!context) {
    throw new Error("useRolePreview must be used within a RolePreviewProvider.");
  }
  return context;
}
