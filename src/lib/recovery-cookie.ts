export function recoveryCookie(flow: string) {
  return "allens-reset-" + flow;
}

export function validRecoveryFlow(flow: unknown): flow is string {
  return typeof flow === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(flow);
}
