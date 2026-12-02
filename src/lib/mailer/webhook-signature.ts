import { createHmac, timingSafeEqual } from "node:crypto";

// Resend signs webhooks with Svix: an HMAC-SHA256 of "id.timestamp.body"
// using the base64 secret after the "whsec_" prefix. Requests older than five
// minutes are refused to stop replays.
export function verifyResendSignature({
  body,
  id,
  timestamp,
  signature,
  secret,
  now = Date.now(),
}: {
  body: string;
  id: string | null;
  timestamp: string | null;
  signature: string | null;
  secret: string;
  now?: number;
}) {
  if (!id || !timestamp || !signature || !secret) return false;
  const seconds = Number(timestamp);
  if (!Number.isFinite(seconds) || Math.abs(now / 1000 - seconds) > 300) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest();
  return signature.split(" ").some((part) => {
    const [version, value] = part.split(",");
    if (version !== "v1" || !value) return false;
    const given = Buffer.from(value, "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
