/** Only allow same-site relative paths as a post-login destination. */
export function safeNextPath(next: string | null | undefined, fallback = "/account") {
  const value = String(next ?? "").trim();
  return value.startsWith("/") && !value.startsWith("//") ? value : fallback;
}
