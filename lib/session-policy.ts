export const SESSION_SECONDS = 2 * 60 * 60;
export const SESSION_MILLISECONDS = SESSION_SECONDS * 1000;
export function sessionExpiresAt(authTimeSeconds: number) { return (authTimeSeconds + SESSION_SECONDS) * 1000; }
export function sessionIsValid(authTimeSeconds: unknown, now = Date.now()) {
  return typeof authTimeSeconds === "number" && Number.isFinite(authTimeSeconds) && authTimeSeconds * 1000 <= now + 60000 && now < sessionExpiresAt(authTimeSeconds);
}
