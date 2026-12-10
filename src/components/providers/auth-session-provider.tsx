"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { AuthSessionUser } from "@/modules/auth";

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
  return <AuthSessionContext.Provider value={{ user }}>{children}</AuthSessionContext.Provider>;
}

export function useAuthSession(): AuthSessionUser | null {
  return useContext(AuthSessionContext).user;
}
