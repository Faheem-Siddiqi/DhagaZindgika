type Env = Record<string, string | undefined>;
export function appOrigin(env: Env = process.env) {
  const hosted = env.VERCEL === "1" || env.VERCEL === "true";
  const domain = env.VERCEL_ENV === "preview" ? env.VERCEL_URL : env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL;
  const raw = env.APP_BASE_URL?.trim() || (hosted && domain ? `https://${domain}` : hosted ? "" : "http://localhost:3000");
  if (!raw) throw Error("Configure APP_BASE_URL or expose Vercel system environment variables.");
  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== "/" || url.search || url.hash || (hosted && (url.protocol !== "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) throw Error("APP_BASE_URL must be the public HTTPS origin on Vercel.");
  return url.origin;
}
