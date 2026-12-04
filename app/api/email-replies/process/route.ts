import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { processEmailReplies } from "@/lib/email-reply-worker";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const secret = process.env.CRON_SECRET || "";
  const provided = request.headers.get("authorization") || "";
  const expected = `Bearer ${secret}`;
  if (secret.length < 32 || Buffer.byteLength(provided) !== Buffer.byteLength(expected) || !timingSafeEqual(Buffer.from(provided), Buffer.from(expected)))
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try { return NextResponse.json(await processEmailReplies()); }
  catch { return NextResponse.json({ error: "Email reply processing is temporarily unavailable. Please try again." }, { status: 503 }); }
}

// Compatible with schedulers that use GET and Authorization: Bearer headers.
export const GET = POST;
