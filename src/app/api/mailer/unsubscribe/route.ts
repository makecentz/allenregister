import { NextResponse } from "next/server";
import { unsubscribeByToken } from "@/lib/mailer/engine";

// One-click unsubscribe (RFC 8058). Gmail and Yahoo POST here from their own
// "Unsubscribe" button, so it must work without a page or a sign-in.
export async function POST(request: Request) {
  const token = new URL(request.url).searchParams.get("t") ?? "";
  await unsubscribeByToken(token, "One-click unsubscribe");
  return new NextResponse("You have been unsubscribed.", { status: 200 });
}

// A person who opens the link in a browser gets the confirmation page instead,
// so link scanners cannot unsubscribe anyone by visiting it.
export async function GET(request: Request) {
  const url = new URL(request.url);
  return NextResponse.redirect(new URL(`/mailer/unsubscribe?t=${encodeURIComponent(url.searchParams.get("t") ?? "")}`, url));
}
