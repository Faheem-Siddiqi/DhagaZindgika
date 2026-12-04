import { SessionBoundary } from "@/components/session-boundary";
import { AppToaster } from "@/components/app-toaster";
import type { Metadata } from "next";

import "./globals.css";

import { en as s, locale } from "@/lib/strings";

export const metadata: Metadata = {
  title: s.title,
  description: s.description,
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang={locale.language} dir={locale.direction}>
      <body><SessionBoundary>{children}</SessionBoundary><AppToaster /></body>
    </html>
  );
}
