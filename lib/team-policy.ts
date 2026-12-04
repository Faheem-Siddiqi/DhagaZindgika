export const ADMIN_EMAIL = "faheem_siddiqi@yahoo.com";
export function isOwnerEmail(email?: string) { return email?.trim().toLowerCase() === ADMIN_EMAIL; }
