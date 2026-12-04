// Public capability flag, never a credential. Rebuild after changing it on Vercel.
export const storageEnabled = process.env.NEXT_PUBLIC_ENABLE_STORAGE === "true";
export const CHAT_PAGE_SIZE = 50;
