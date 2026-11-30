import { NextResponse } from "next/server";
import { runMailerJobs } from "@/lib/mailer/engine";

export const maxDuration = 60;

// Called by Vercel Cron (see vercel.json). Vercel sends the CRON_SECRET as a
// bearer token, so nobody else can trigger sends.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`)
    return new NextResponse("Unauthorized", { status: 401 });
  try {
    return NextResponse.json(await runMailerJobs());
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Mailer job failed" },
      { status: 500 },
    );
  }
}
