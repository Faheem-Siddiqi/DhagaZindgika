"use client";
import { useEffect } from "react";
import { showToast, type ToastTone } from "@/lib/toast";

// Bridge for feedback driven by subscriptions or existing component state.
// Sonner owns rendering, stacking, timers and dismissal through the root Toaster.
export function FeedbackToast({ message, tone = "error" }: { message: string; tone?: ToastTone }) {
  useEffect(() => {
    if (message) showToast(message, tone);
  }, [message, tone]);
  return null;
}
