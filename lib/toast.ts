"use client";
import { toast } from "sonner";

export type ToastTone = "error" | "success" | "info";

export function friendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error || "Please try again in a moment.");
  if (/auth\/(invalid-credential|wrong-password|user-not-found)/.test(message))
    return "The email or password doesn’t match. Please check both and try again.";
  if (/auth\/network-request-failed|Failed to fetch|NetworkError/.test(message))
    return "We couldn’t connect. Check your internet connection and try again.";
  if (message.includes("auth/too-many-requests"))
    return "There have been several sign-in attempts. Please wait a few minutes and try again.";
  if (message.startsWith("Firebase:"))
    return "We couldn’t complete that action. Please try again, or sign in again if the problem continues.";
  return message;
}

// One library-backed entry point for notifications throughout the application.
export function showToast(message: string, tone: ToastTone = "info") {
  const description = tone === "error" ? friendlyError(message) : message;
  return toast[tone](tone === "error" ? "Please check" : tone === "success" ? "All set" : "Update", {
    id: `${tone}:${description}`,
    description,
    duration: tone === "error" ? 10000 : 6000,
  });
}

export const notify = {
  error: (error: unknown) => showToast(friendlyError(error), "error"),
  success: (message: string) => showToast(message, "success"),
  info: (message: string) => showToast(message, "info"),
};
