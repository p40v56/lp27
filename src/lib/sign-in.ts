// How someone signs in: a code sent to their e-mail address, a code sent to
// their phone on WhatsApp, or a password. The rules that need no network live
// here: which number stands for which account, and when a code may be sent.
import { groupReferent, recipientGuests } from "./reminders";
import { normalizeContact } from "./wedding-rules";
import type { WeddingSettings } from "./wedding-settings";

export const signInMethods = ["email", "phone", "password"] as const;
export type SignInMethod = (typeof signInMethods)[number];

/** A number as the site keeps it ("+33612345678"), or empty when it is not a real one. */
export function phoneNumber(value: string) {
  try {
    return normalizeContact("whatsapp", value);
  } catch {
    return "";
  }
}

const digits = (value: string | null | undefined) => (value ?? "").replace(/\D/g, "");

/** What stands between the settings and a code sent by phone; empty when everything is ready. */
export function phoneCodeBlock(
  settings: Pick<WeddingSettings, "phoneCodes" | "codeTemplate" | "codeVerified">,
  connected: boolean,
) {
  if (!connected) return "WhatsApp n’est pas connecté au projet.";
  if (!settings.codeTemplate) return "Indiquez le nom du modèle des codes de connexion.";
  if (!settings.codeVerified) return "Envoyez d’abord un code de test réussi.";
  if (!settings.phoneCodes) return "Le code par téléphone n’est pas activé.";
  return "";
}

/** A code was sent to this account less than a minute ago: the next one waits. */
export const codeSpacing = 60_000;
export function codeTooSoon(lastSentAt: string | null | undefined, now = Date.now()) {
  const last = lastSentAt ? new Date(lastSentAt).getTime() : NaN;
  return Number.isFinite(last) && now - last < codeSpacing && now >= last;
}

type Recipient = {
  id: string;
  group_id: string;
  name: string;
  sign_in_email: string;
  recipient_slot: number;
};

/**
 * Whose space a number opens. The number must be one a group gave with the
 * agreement to receive the wedding's messages, and belong to one group only.
 * It signs in the recipient who is the person holding that number; when that
 * person does not sign in themselves, the group's first recipient.
 */
export function recipientForNumber<R extends Recipient>(input: {
  number: string;
  contacts: {
    group_id: string;
    channel: string;
    destination: string;
    consent_at: string | null;
    opted_out: boolean;
  }[];
  guests: { id: string; group_id: string; name: string; email: string; whatsapp: string }[];
  /** The people who sign in, revoked ones left out. */
  recipients: R[];
}): R | undefined {
  const wanted = digits(input.number);
  if (!wanted) return undefined;
  const groups = new Set(
    input.contacts
      .filter(
        (c) =>
          c.channel === "whatsapp" &&
          digits(c.destination) === wanted &&
          !!c.consent_at &&
          !c.opted_out,
      )
      .map((c) => c.group_id),
  );
  if (groups.size !== 1) return undefined;
  const [groupId = ""] = groups;
  const signIns = input.recipients
    .filter((r) => r.group_id === groupId)
    .sort((a, b) => a.recipient_slot - b.recipient_slot);
  const members = input.guests.filter((g) => g.group_id === groupId);
  const holders = members.filter((g) => digits(g.whatsapp) === wanted);
  const guestOf = recipientGuests(signIns, members);
  const own =
    holders.length === 1
      ? signIns.find((r) => guestOf.get(r.sign_in_email)?.id === holders[0]?.id)
      : undefined;
  return own ?? groupReferent(signIns, groupId);
}

/**
 * Whose space an e-mail address opens. The address of a head of family opens
 * their own access. Any other guest's address opens their group's space too,
 * through the access of the head of family, as long as the address belongs to
 * one group only.
 */
export function recipientForEmail<R extends Recipient>(input: {
  email: string;
  guests: { group_id: string; email: string }[];
  /** The people who sign in, revoked ones left out. */
  recipients: R[];
}): R | undefined {
  const wanted = input.email.trim().toLowerCase();
  if (!wanted) return undefined;
  const own = input.recipients.find((r) => r.sign_in_email.toLowerCase() === wanted);
  if (own) return own;
  const groups = new Set(
    input.guests.filter((g) => g.email.trim().toLowerCase() === wanted).map((g) => g.group_id),
  );
  if (groups.size !== 1) return undefined;
  const [groupId = ""] = groups;
  return groupReferent(input.recipients, groupId);
}

/** The administrator a number stands for: one account only, and still an administrator. */
export function adminForNumber(number: string, phones: Record<string, string>, adminIds: string[]) {
  const wanted = digits(number);
  if (!wanted) return undefined;
  const found = Object.entries(phones)
    .filter(([id, phone]) => digits(phone) === wanted && adminIds.includes(id))
    .map(([id]) => id);
  return found.length === 1 ? found[0] : undefined;
}
