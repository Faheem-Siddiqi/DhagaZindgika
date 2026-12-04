import { chatStrings as cs } from "@/lib/chat-strings";
import { FeedbackToast } from "./feedback-toast";

export function EmailNotice({ status }: { status?: string }) {
  if (!status) return null;
  return (
    <FeedbackToast key={status} tone={status === "sent" ? "success" : "error"} message={status === "sent" ? cs.emailSent : cs.emailFailed} />
  );
}
