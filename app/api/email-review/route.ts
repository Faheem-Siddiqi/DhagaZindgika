import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { inspectEmailReview, submitEmailReview } from "@/lib/email-review";
import { adminDb } from "@/lib/admin";
import { limit } from "@/lib/security";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    if (request.headers.get("origin") && request.headers.get("origin") !== request.nextUrl.origin) return NextResponse.json({ error: "Please open the review link directly from your email." }, { status: 403 });
    const raw = await request.text();
    if (raw.length > 12000) throw Error("Please shorten your remarks.");
    const body = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/), action: z.enum(["preview", "submit"]), status: z.enum(["accepted", "declined"]).optional(), remarks: z.string().max(2000).optional() }).parse(JSON.parse(raw));
    const review = await inspectEmailReview(body.token);
    await limit("email-review:" + body.token, 30);
    if (body.action === "submit") {
      if (!body.status) throw Error("Please choose Accept or Reject.");
      const remarks = body.remarks || "";
      if (body.status === "declined" && !remarks.trim()) throw Error("Please add a reason for rejecting this request.");
      return NextResponse.json(await submitEmailReview(body.token, body.status, remarks));
    }
    if (!review.available) return NextResponse.json({ available: false, status: review.status });
    const messages = await adminDb.collection("conversations/" + review.link.conversationId + "/messages").orderBy("createdAt", "asc").limit(1).get();
    return NextResponse.json({ available: true, employeeCode: review.employeeCode, phone: review.phone, category: review.category,
      message: String(messages.docs[0]?.data().text || "This request includes an attachment. Sign in to Dhaga to review it.") });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: /^(Please |This )/.test(message) ? message : "This review link is invalid or unavailable. Please use the link in your email or sign in to Dhaga." }, { status: 400 });
  }
}
