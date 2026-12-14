// The sealed envelope shown when a personal link opens the invitation card: the
// link arms it, the card plays it once, and opening it disarms it. Kept for the
// visit only: walking through the site afterwards never shows it again.
const key = "wedding-envelope";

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
