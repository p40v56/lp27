// What the mail service and WhatsApp tell the site about messages it already
// sent: whether they arrived, why they did not, and when someone asks to stop.
// Everything here only reads and checks; nothing touches the database.

const encoder = new TextEncoder();

async function hmacSha256(key: Uint8Array, text: string) {
  const imported = await crypto.subtle.importKey(
    "raw",
    key as BufferSource,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", imported, encoder.encode(text)));
}

function fromBase64(value: string) {
  try {
    return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
  } catch {
    return new Uint8Array();
  }
}

function fromHex(value: string) {
  if (!/^([0-9a-f]{2})+$/i.test(value)) return new Uint8Array();
  return Uint8Array.from(value.match(/../g) ?? [], (pair) => parseInt(pair, 16));
}

/** Compares two signatures without stopping at the first difference. */
function sameBytes(a: Uint8Array, b: Uint8Array) {
  if (!a.length || a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return difference === 0;
}

/** How old, in seconds, a signed notification may be before it is refused. */
export const signatureTolerance = 300;

/**
 * True when a notification really comes from the mail service: it is signed
 * with the secret the service gave for this address, and it is recent.
 * `body` is the text exactly as received.
 */
export async function verifyMailSignature(input: {
  secret: string;
  id: string | null;
  timestamp: string | null;
  signature: string | null;
  body: string;
  now?: number;
}) {
  const { secret, id, timestamp, signature, body } = input;
  if (!secret || !id || !timestamp || !signature) return false;
  const sentAt = Number(timestamp);
  const now = Math.floor((input.now ?? Date.now()) / 1000);
  if (!Number.isFinite(sentAt) || Math.abs(now - sentAt) > signatureTolerance) return false;
  const key = fromBase64(secret.startsWith("whsec_") ? secret.slice(6) : secret);
  if (!key.length) return false;
  const expected = await hmacSha256(key, `${id}.${timestamp}.${body}`);
  // The header can carry several signatures, each written "v1,<signature>".
  return signature
    .split(" ")
    .map((part) => part.split(","))
    .some(([version, value]) => version === "v1" && sameBytes(fromBase64(value ?? ""), expected));
}

/** True when a notification really comes from WhatsApp: signed with the application's secret. */
export async function verifyWhatsAppSignature(input: {
  secret: string;
  signature: string | null;
  body: string;
}) {
  const { secret, signature, body } = input;
  if (!secret || !signature?.startsWith("sha256=")) return false;
  const expected = await hmacSha256(encoder.encode(secret), body);
  return sameBytes(fromHex(signature.slice(7)), expected);
}

/**
 * What a notification changes for one message already sent.
 * from: the states a delivery may be in for the change to apply, so that a
 * late or repeated notification never undoes a more recent one.
 */
export type DeliveryChange = {
  providerId: string;
  status: "sent" | "delivered" | "failed";
  reason: string | null;
  from: ("sent" | "delivered")[];
};

function field(value: unknown, key: string): unknown {
  return value && typeof value === "object" ? Reflect.get(value, key) : undefined;
}
function text(value: unknown, max = 300) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Reads one notification of the mail service; null when it changes nothing here. */
export function readMailEvent(payload: unknown): DeliveryChange | null {
  const providerId = text(field(field(payload, "data"), "email_id"), 200);
  if (!providerId) return null;
  const data = field(payload, "data");
  const detail = (key: string, name: string) => text(field(field(data, key), name));
  switch (field(payload, "type")) {
    case "email.delivered":
      return { providerId, status: "delivered", reason: null, from: ["sent"] };
    case "email.delivery_delayed":
      return {
        providerId,
        status: "sent",
        reason: "Livraison retardée : nouvel essai en cours",
        from: ["sent"],
      };
    case "email.complained":
      return {
        providerId,
        status: "delivered",
        reason: "Signalé comme indésirable par le destinataire",
        from: ["sent", "delivered"],
      };
    case "email.bounced": {
      const why = detail("bounce", "message");
      return {
        providerId,
        status: "failed",
        reason: `Rejeté par la messagerie du destinataire${why ? ` : ${why}` : ""}`,
        from: ["sent", "delivered"],
      };
    }
    case "email.failed": {
      const why = detail("failed", "reason");
      return {
        providerId,
        status: "failed",
        reason: `Non envoyé par le service d’e-mail${why ? ` : ${why}` : ""}`,
        from: ["sent"],
      };
    }
    default:
      return null;
  }
}

const stopWords = new Set(["STOP", "ARRET", "UNSUBSCRIBE", "توقف", "وقف"]);

/** True when a reply asks to receive nothing more, whatever its case or accents. */
export function isStopWord(value: string) {
  const word = value
    .trim()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[.!\s]+$/g, "")
    .toUpperCase();
  return stopWords.has(word);
}

/**
 * Reads one notification of WhatsApp: what became of messages already sent,
 * and the numbers (digits only) that answered STOP.
 */
export function readWhatsAppEvents(payload: unknown) {
  const changes: DeliveryChange[] = [];
  const stops: string[] = [];
  for (const entry of list(field(payload, "entry"))) {
    for (const change of list(field(entry, "changes"))) {
      const value = field(change, "value");
      for (const status of list(field(value, "statuses"))) {
        const providerId = text(field(status, "id"), 200);
        const state = field(status, "status");
        if (!providerId) continue;
        // "read" also proves the message arrived: WhatsApp may skip "delivered".
        if (state === "delivered" || state === "read")
          changes.push({ providerId, status: "delivered", reason: null, from: ["sent"] });
        if (state === "failed") {
          const error = list(field(status, "errors"))[0];
          const title = text(field(error, "title")) || text(field(error, "message"));
          const details = text(field(field(error, "error_data"), "details"));
          const code = field(error, "code");
          changes.push({
            providerId,
            status: "failed",
            reason:
              [
                "Refusé par WhatsApp",
                [title, details].filter(Boolean).join(" · "),
                typeof code === "number" ? `code ${code}` : "",
              ]
                .filter(Boolean)
                .join(" : ")
                .slice(0, 500) || "Refusé par WhatsApp",
            from: ["sent", "delivered"],
          });
        }
      }
      for (const message of list(field(value, "messages"))) {
        const from = text(field(message, "from"), 30).replace(/\D/g, "");
        const body =
          text(field(field(message, "text"), "body"), 60) ||
          text(field(field(message, "button"), "text"), 60);
        if (from && body && isStopWord(body)) stops.push(from);
      }
    }
  }
  return { changes, stops: [...new Set(stops)] };
}

/** The most text a template variable carries, so the whole message stays within WhatsApp's limit. */
export const whatsappTextLimit = 700;

/**
 * A text as a WhatsApp template variable accepts it: on one line, without
 * tabs or runs of spaces, and short enough.
 */
export function whatsappParam(value: string, max = whatsappTextLimit) {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}
