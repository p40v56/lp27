// The short form of a personal link: the site's address, "invite", the group's
// name written for an address, and four letters or digits. Nothing here needs
// the server: what does (working the four characters out, counting the wrong
// tries) lives with the sending.

/** The characters of a link's code: no 0/o, 1/l/i, which are read for one another. */
export const shortCodeAlphabet = "abcdefghjkmnpqrstuvwxyz23456789";
export const shortCodeLength = 4;
export const shortCodePattern = /^[a-hj-km-np-z2-9]{4}$/;
export const groupSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A group's name as an address shows it: "Famille Dupont-Éloi" gives "famille-dupont-eloi". */
export function groupSlug(name: string) {
  const slug = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  // A name written without any Latin letter or digit still needs a word in its address.
  return slug || "invitation";
}

/**
 * The four characters that stand for a personal link, taken from the long link
 * itself (64 hexadecimal characters): the same link always gives the same code,
 * and a renewed link a new one.
 */
export function shortCode(token: string) {
  if (!/^[a-f0-9]{16,}$/.test(token)) return "";
  const size = BigInt(shortCodeAlphabet.length);
  let value = BigInt(`0x${token.slice(0, 16)}`);
  let code = "";
  for (let i = 0; i < shortCodeLength; i++) {
    code += shortCodeAlphabet[Number(value % size)];
    value /= size;
  }
  return code;
}

/** What follows the site's address in a personal link: the short form, or the long one. */
export function linkPath(input: { token: string; groupName: string; short: boolean }) {
  const code = input.short ? shortCode(input.token) : "";
  return code ? `invite/${groupSlug(input.groupName)}/${code}` : `lien/${input.token}`;
}

/**
 * What is counted, and how much of it is let through in an hour: for one key
 * (a group, an address, a number), and for the whole site. Past either, the
 * door waits for the hour to pass.
 *  - link: wrong codes of short links, by group;
 *  - ask: sign-in codes asked for, by address or number (each one is a message sent);
 *  - code: wrong sign-in codes, by address or number.
 */
export const attemptLimits = {
  link: { perKey: 5, overall: 30 },
  ask: { perKey: 5, overall: 60 },
  code: { perKey: 5, overall: 100 },
} as const;
export type AttemptKind = keyof typeof attemptLimits;
export const attemptWindow = 60 * 60 * 1000;

/** How many wrong codes are let through in an hour: for one group, and for the whole site. */
export const linkTries = {
  perGroup: attemptLimits.link.perKey,
  overall: attemptLimits.link.overall,
  window: attemptWindow,
} as const;

/** The name a wrong try is kept under: when it happened, then a few characters so that two never collide. */
export const tryName = (now: number, salt: string) => `${now}-${salt}`;

/** Among kept tries, the ones still counted (made within the last hour) and the ones to forget. */
export function sortTries(names: string[], now: number) {
  const counted: string[] = [];
  const expired: string[] = [];
  for (const name of names) {
    const at = Number(name.split("-")[0]);
    if (Number.isFinite(at) && at <= now && now - at < attemptWindow) counted.push(name);
    else expired.push(name);
  }
  return { counted, expired };
}
