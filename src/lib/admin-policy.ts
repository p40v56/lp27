/** The mail service's own test address: it only delivers to the owner of the mail account. */
export const rescueSender = "onboarding@resend.dev";

/**
 * The addresses an administrator's sign-in code may be sent from, best first:
 * the sending address once a test proved it, the last address a test proved
 * (the current one may just have been changed), then the mail service's own
 * test address. An administrator can therefore always ask for a code, whatever
 * the sending settings are: those settings are only reachable once signed in.
 */
export function adminCodeSenders(config: Record<string, unknown>): string[] {
  const address = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const senders = [
    config["sender_verified"] === true ? address(config["sender_email"]) : "",
    address(config["proven_sender_email"]),
    rescueSender,
  ];
  return [...new Set(senders.filter(Boolean))];
}

export function jsonText(value: unknown, language = "fr"): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const result = Reflect.get(value, language);
  return typeof result === "string" ? result : "";
}
