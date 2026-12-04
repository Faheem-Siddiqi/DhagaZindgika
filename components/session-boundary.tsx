"use client";
import { useEffect, useRef, useState } from "react";
import { onIdTokenChanged, signOut, type User } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { sessionExpiresAt, sessionIsValid } from "@/lib/session-policy";
import { notify } from "@/lib/toast";

export function SessionBoundary({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [version, setVersion] = useState(0);
  const previousUser = useRef<string | null>(null);
  useEffect(() => {
    let active = true, generation = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reveal = () => { delete document.documentElement.dataset.sessionChecking; };
    async function validate(user: User | null, refresh = false) {
      const current = ++generation;
      clearTimeout(timer);
      try {
        if (user) {
          const token = await user.getIdTokenResult(refresh);
          if (!active || current !== generation || user !== auth.currentUser) return;
          const authTime = Number(token.claims.auth_time);
          if (!sessionIsValid(authTime)) {
            notify.info("Your two-hour session has ended. Please sign in again.");
            await signOut(auth);
            return;
          }
          timer = setTimeout(() => void validate(auth.currentUser), Math.max(0, sessionExpiresAt(authTime) - Date.now()));
        }
        if (!active || current !== generation) return;
        if (!user && previousUser.current) setVersion(value => value + 1);
        previousUser.current = user?.uid ?? null;
        setReady(true);
        reveal();
      } catch {
        if (active && current === generation) await signOut(auth);
      }
    }
    const unsubscribe = onIdTokenChanged(auth, user => void validate(user));
    const hide = () => { document.documentElement.dataset.sessionChecking = "true"; };
    const restore = () => { hide(); void auth.authStateReady().then(() => validate(auth.currentUser, true)); };
    const visible = () => { if (document.visibilityState === "visible") void validate(auth.currentUser); };
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    window.addEventListener("popstate", restore);
    document.addEventListener("visibilitychange", visible);
    return () => { active = false; generation++; clearTimeout(timer); unsubscribe(); reveal(); window.removeEventListener("pagehide", hide); window.removeEventListener("pageshow", restore); window.removeEventListener("popstate", restore); document.removeEventListener("visibilitychange", visible); };
  }, []);
  if (!ready) return <p className="p-6 text-sm" role="status">Checking your session...</p>;
  return <div key={version} data-session-view>{children}</div>;
}
