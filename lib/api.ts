import { en as s } from "./strings";
import { signOut } from "firebase/auth";
import { auth } from "./firebase";
export async function action(type: string, data: Record<string, unknown> = {}) {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/action", {
    method: "POST",
    cache: "no-store",
    keepalive: type === "presence",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ type, ...data }),
  });
  const result = await response
    .json()
    .catch(() => ({ error: s.backendUnavailable }));
  if (result.sessionExpired) await signOut(auth);
  if (!response.ok) throw Error(result.error ?? s.retry);
  return result;
}
