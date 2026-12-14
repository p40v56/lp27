// The sealed envelope the invitation card arrives in. When it is shown is the
// administrators' choice (every opening of the card, or the first on each
// device); a personal link also arms it, so that it stands from the first
// instant, before the page has loaded.
const key = "wedding-envelope";
const seenKey = "wedding-envelope-seen";
const modeKey = "wedding-envelope-mode";

/**
 * When the envelope is shown, as the administrators chose: every time the
 * card is opened, the first time only on each device, or never.
 */
export const envelopeModes = ["always", "first", "off"] as const;
export type EnvelopeMode = (typeof envelopeModes)[number];

/** Reads the setting; anything else than a known choice is "the first time only". */
export const readEnvelopeMode = (value: unknown): EnvelopeMode =>
  envelopeModes.find((mode) => mode === value) ?? "first";

const kept = (name: string) => {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
};
const keep = (name: string, value: string) => {
  try {
    localStorage.setItem(name, value);
  } catch {
    // A browser that keeps nothing shows the envelope as if it were the first time.
  }
};

/** True when this device has already opened the envelope. */
export const envelopeSeen = () => kept(seenKey) === "1";

/** Whether the card is first an envelope, now that the administrators' choice is known. */
export function envelopeDue(mode: EnvelopeMode) {
  // The choice is kept for the next visit, when the envelope must stand before the page has loaded.
  keep(modeKey, mode);
  return mode === "always" || (mode === "first" && !envelopeSeen());
}

/**
 * Whether the envelope should already stand while the page loads, before the
 * choice is known: a personal link just opened the card, or the choice kept
 * from the last visit says so.
 */
export function envelopeLikely() {
  const mode = kept(modeKey);
  return envelopeArmed() || mode === "always" || (mode === "first" && !envelopeSeen());
}

/** The envelope was opened: this device has seen it, and the link's arming is spent. */
export function markEnvelopeOpened() {
  keep(seenKey, "1");
  disarmEnvelope();
}

/** How long the envelope takes to open, from the touch on its seal to the card standing alone. */
export const envelopeDuration = 2900;

export function armEnvelope() {
  try {
    sessionStorage.setItem(key, "1");
  } catch {
    // A browser that keeps nothing shows the card at once.
  }
}

export function envelopeArmed() {
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function disarmEnvelope() {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Nothing was kept.
  }
}
