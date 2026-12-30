/** Only allow same-site relative paths as a post-login destination. */
export function safeNextPath(next: string | null | undefined, fallback = "/account") {
  const value = String(next ?? "").trim();
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /[\r\n\t]/.test(value))
    return fallback;
  return value;
}
