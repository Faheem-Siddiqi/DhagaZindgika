"use client";
import { useEffect } from "react";
import { Toaster } from "sonner";
import { notify } from "@/lib/toast";

export function AppToaster() {
  useEffect(() => {
    let lastInvalid = 0;
    const onInvalid = (event: Event) => {
      const field = event.target;
      if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)) return;
      event.preventDefault();
      // A submit can invalidate several fields; focus and report the first one.
      if (Date.now() - lastInvalid < 250) return;
      lastInvalid = Date.now();
      const label = field.getAttribute("aria-label") || field.labels?.[0]?.textContent?.trim().split("\n")[0] || "This field";
      notify.error(`${label}: ${field.validationMessage}`);
      field.focus();
    };
    document.addEventListener("invalid", onInvalid, true);
    return () => document.removeEventListener("invalid", onInvalid, true);
  }, []);

  return <Toaster position="bottom-right" richColors closeButton visibleToasts={3} gap={12} toastOptions={{ style: { fontFamily: "Arial, Helvetica, sans-serif", borderRadius: "16px" } }} />;
}
