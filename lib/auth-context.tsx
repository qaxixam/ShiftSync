"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "./api/client";
import { AckResponse, MeResponse } from "./api/schemas";
import type { SessionUser } from "./api/types";

type State = { status: "loading" } | { status: "anon" } | { status: "authed"; me: SessionUser };

interface Ctx {
  state: State;
  me: SessionUser | null;
  canManage: boolean;
  signIn: (user: SessionUser) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<Ctx | null>(null);

/**
 * Who is signed in. The session itself is an HttpOnly cookie the browser cannot read, so on load the app
 * asks the server (GET /api/auth/me) instead of looking in storage. Read-only user data lives here;
 * the token never reaches JavaScript.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const router = useRouter();
  const qc = useQueryClient();

  useEffect(() => {
    let cancelled = false;
    api("/api/auth/me", MeResponse)
      .then(({ user }) => !cancelled && setState({ status: "authed", me: user }))
      .catch((err) => {
        // 401 simply means "not signed in". Anything else (server down) also lands on the sign-in page,
        // where the person can try again.
        if (!(err instanceof ApiError && err.status === 401)) console.error("Could not check the session:", err);
        if (!cancelled) setState({ status: "anon" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const signIn = useCallback((user: SessionUser) => setState({ status: "authed", me: user }), []);

  const signOut = useCallback(async () => {
    try {
      await api("/api/auth/logout", AckResponse, { method: "POST" });
    } catch (err) {
      console.error("Sign-out request failed; clearing this device anyway:", err);
    }
    try {
      localStorage.removeItem("shiftsync.clockedIn"); // this device's memory of who is clocked in
    } catch {}
    qc.clear();
    setState({ status: "anon" });
    router.replace("/login");
  }, [qc, router]);

  const value = useMemo<Ctx>(() => {
    const me = state.status === "authed" ? state.me : null;
    return { state, me, canManage: me?.role === "admin" || me?.role === "manager", signIn, signOut };
  }, [state, signIn, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
