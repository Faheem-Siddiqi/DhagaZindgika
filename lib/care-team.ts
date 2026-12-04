import { appOrigin } from "./app-origin";
import "server-only";
import { ADMIN_EMAIL, isOwnerEmail } from "./team-policy";
import { defaultNotificationEmail } from "./email";
import { createHash } from "node:crypto";
import { adminAuth, adminDb } from "./admin";
import { z } from "zod";
export const defaultWhatsapp = () =>
  /^\+[1-9]\d{7,14}$/.test(process.env.ADMIN_DEFAULT_WHATSAPP || "")
    ? process.env.ADMIN_DEFAULT_WHATSAPP!
    : "+923075011252";
const accountSchema = z
  .array(
    z.object({
      email: z.email(),
      notificationEmail: z.email().optional(),
      password: z.string().min(12),
      name: z.string().optional(),
      fullName: z.string().min(2).optional(),
      designation: z.string().trim().max(100).optional(),
      whatsapp: z.string().regex(/^\+[1-9]\d{7,14}$/),
      active: z.boolean().optional(),
    }),
  )
  .max(50);
function configuredStaff() {
  try {
    const entries = accountSchema.parse(
        JSON.parse(process.env.ADMIN_ACCOUNTS_JSON || "[]"),
      ),
      seen = new Set<string>();
    return entries
      .filter((p) => {
        const email = p.email.toLowerCase();
        if (!isOwnerEmail(email) || p.active === false || seen.has(email)) return false;
        seen.add(email);
        return true;
      })
      .map((p) => ({
        ...p,
        notificationEmail: p.notificationEmail || p.email,
        fullName: p.fullName || p.name || p.email.split("@")[0],
        email: p.email.toLowerCase(),
        key:
          "env-" +
          createHash("sha256")
            .update(p.email.toLowerCase())
            .digest("hex")
            .slice(0, 24),
      }));
  } catch {
    throw Error(
      "Please configure ADMIN_ACCOUNTS_JSON with fullName, email, password and international WhatsApp number.",
    );
  }
}
// Return public fields from both the owner configuration and invited care-team profiles.
export async function careDirectory() {
  return (await careTeam()).map(p => ({ id: p.key, fullName: p.fullName, designation: p.designation }));
}
export function configuredContact(email?: string) {
  const person = configuredStaff().find(
    (p) => p.email === email?.toLowerCase(),
  );
  return person
    ? { fullName: person.fullName, notificationEmail: person.notificationEmail }
    : undefined;
}
export async function careTeam(recipientId?: string) {
  const configured = configuredStaff();
  const entries = recipientId?.startsWith("env-")
    ? configured.filter((p) => p.key === recipientId)
    : configured;
  if (configured.length && !entries.length) return [];
  if (entries.length) {
    const people = await Promise.all(
      entries.map(async (entry) => {
        let user;
        try {
          user = await adminAuth.getUserByEmail(entry.email);
        } catch (e) {
          if ((e as { code?: string }).code !== "auth/user-not-found") throw e;
          if (
            process.env.NEXT_PUBLIC_USE_EMULATORS !== "true" &&
            (entry.email.endsWith(".invalid") ||
              entry.password.startsWith("DUMMY-"))
          )
            throw Error(
              "Please replace dummy ENV staff credentials before cloud use.",
            );
          try {
            user = await adminAuth.createUser({
              email: entry.email,
              password: entry.password,
              displayName: entry.fullName,
            });
          } catch (collision) {
            if (
              (collision as { code?: string }).code !==
              "auth/email-already-exists"
            )
              throw collision;
            user = await adminAuth.getUserByEmail(entry.email);
          }
        }
        if (user.disabled) return null;
        const ref = adminDb.doc("staff/" + user.uid);
        const profile = await adminDb.runTransaction(async (tx) => {
          const current = (await tx.get(ref)).data();
          if (current) {
            if (
              current.role !== "admin" || current.mustChangePassword !== false ||
              current.email !== entry.email ||
              current.fullName !== entry.fullName ||
              current.whatsapp !== entry.whatsapp ||
              current.designation !== (entry.designation || "")
            )
              tx.update(ref, {
                role: "admin", mustChangePassword: false,
                email: entry.email,
                fullName: entry.fullName,
                whatsapp: entry.whatsapp,
                designation: entry.designation || "",
              });
            return current;
          }
          const created = {
            role: "admin",
            email: entry.email,
            active: true,
            mustChangePassword: false,
            name: entry.name || entry.fullName,
            fullName: entry.fullName,
            designation: entry.designation || "",
            whatsapp: entry.whatsapp,
            createdAt: Date.now(),
          };
          tx.create(ref, created);
          return created;
        });
        if (!profile.active || !["admin", "doctor"].includes(profile.role))
          return null;
        return {
          id: user.uid,
          notificationEmail: entry.notificationEmail,
          key: entry.key,
          fullName: entry.fullName,
          designation: entry.designation || "",
          whatsapp: entry.whatsapp,
        };
      }),
    );
    const configuredPeople = people.filter((p): p is NonNullable<typeof p> => p !== null);
    if (recipientId?.startsWith("env-")) return configuredPeople;
    const managed = await managedCareTeam();
    return [...configuredPeople, ...managed.filter(p => !configuredPeople.some(c => c.id === p.id))].filter(p => !recipientId || p.id === recipientId);

  }
  return (await managedCareTeam()).filter(p => !recipientId || p.id === recipientId);
}
async function managedCareTeam() {
  const owner = await adminAuth.getUserByEmail(ADMIN_EMAIL).catch(error => {
    if (error.code === "auth/user-not-found") return null;
    throw error;
  });
  const snapshot = await adminDb
    .collection("staff")
    .where("active", "==", true)
    .limit(50)
    .get();
  return snapshot.docs
    .filter((d) => ["admin", "doctor"].includes(d.data().role) && (!isOwnerEmail(d.data().email) || d.id === owner?.uid))
    .map((d) => ({
      id: d.id,
      key: d.id,
      designation: String(d.data().designation || ""),
      notificationEmail: String(
        d.data().notificationEmail || d.data().email || defaultNotificationEmail(),
      ),
      fullName: String(
        d.data().fullName || d.data().name || "Care team member",
      ),
      whatsapp: /^\+[1-9]\d{7,14}$/.test(String(d.data().whatsapp || ""))
        ? String(d.data().whatsapp)
        : defaultWhatsapp(),
    }));
}
export function portalUrl(id: string) {
  const base = new URL(appOrigin());
  if (!["https:", "http:"].includes(base.protocol))
    throw Error("Invalid app base URL.");
  return new URL("/staff?chat=" + encodeURIComponent(id), base).toString();
}
