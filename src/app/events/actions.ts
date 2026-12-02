"use server";

import { headers } from "next/headers";
import { resendTicketsByEmail, type ResendResult } from "@/lib/ticket-resend";

export async function resendTicketsAction(_previous: ResendResult | null, formData: FormData): Promise<ResendResult> {
  const requestHeaders = await headers();
  const requester = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || requestHeaders.get("x-real-ip") || null;
  try {
    return await resendTicketsByEmail(String(formData.get("email") ?? ""), requester);
  } catch {
    return { ok: false, message: "We couldn't resend tickets right now. Please try again shortly." };
  }
}
