// What a guest receives by e-mail: the administrators' own words, in a plain
// frame, with one button. The words around them (the button, the note under
// it) follow the language of the person written to.
import type { WeddingLocale } from "./wedding-copy";

export type MailKind = "announcement" | "reminder" | "invitation" | "seating";

type MailCopy = {
  /** The button of an invitation, which carries the personal link. */
  openInvitation: string;
  /** The button of every other message, which opens the site's sign-in. */
  openSpace: string;
  openTable: string;
  /** Before the list of replies still awaited, in a reminder. */
  missing: string;
  personalLink: string;
  signIn: string;
  footer: string;
};

const copy: Record<WeddingLocale, MailCopy> = {
  fr: {
    openInvitation: "Ouvrir mon invitation",
    openSpace: "Ouvrir l’espace invités",
    openTable: "Trouver ma table",
    missing: "Il nous manque encore la réponse de :",
    personalLink: "Ce lien est personnel : merci de ne pas le transférer.",
    signIn: "Connectez-vous avec l’adresse e-mail à laquelle ce message vous est envoyé.",
    footer: "Vous recevez ce message parce que vous êtes invité à notre mariage.",
  },
  en: {
    openInvitation: "Open my invitation",
    openSpace: "Open the guest space",
    openTable: "Find my table",
    missing: "We are still waiting for the reply of:",
    personalLink: "This link is personal: please do not forward it.",
    signIn: "Sign in with the e-mail address this message was sent to.",
    footer: "You are receiving this message because you are invited to our wedding.",
  },
  ar: {
    openInvitation: "افتحوا دعوتي",
    openSpace: "افتحوا مساحة المعازيم",
    openTable: "لاقوا طاولتي",
    missing: "بعدنا ناطرين جواب:",
    personalLink: "هالرابط شخصي: ما تبعتوه لحدا.",
    signIn: "فوتوا بالإيميل يلّي وصلتكن عليه هالرسالة.",
    footer: "وصلتكن هالرسالة لأنكن معزومين عَ عرسنا.",
  },
  "ar-Latn": {
    openInvitation: "Fta7o da3wti",
    openSpace: "Fta7o masa7et el ma3azim",
    openTable: "Le2o tawelti",
    missing: "Ba3dna natrin jweb:",
    personalLink: "Hal link shakhsi: ma teb3ato la 7ada.",
    signIn: "Fouto bel email yalli woslitkon 3le hal risele.",
    footer: "Woslitkon hal risele la2ankon ma3zoumin 3a 3ersna.",
  },
};

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Where a message sends its reader: an invitation to its personal link, the rest to the site. */
export function mailLink(kind: MailKind, origin: string, token?: string) {
  if (kind === "invitation" && token) return `${origin}/lien/${token}`;
  return kind === "seating" ? `${origin}/reponse#seating` : `${origin}/`;
}

/** The site's own address, and nothing else, from what the browser reports. */
export function siteOrigin(value: string) {
  try {
    const url = new URL(value);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    return url.protocol === "https:" || (local && url.protocol === "http:") ? url.origin : "";
  } catch {
    return "";
  }
}

export function composeMail(input: {
  kind: MailKind;
  subject: string;
  body: string;
  locale: WeddingLocale;
  link: string;
  /** For a reminder: the names still awaited, as one line. */
  missing?: string;
  /** Shown above the text when the settings hold the couple's names. */
  coupleNames?: string;
}) {
  const words = copy[input.locale];
  const button =
    input.kind === "invitation"
      ? words.openInvitation
      : input.kind === "seating"
        ? words.openTable
        : words.openSpace;
  const note = input.kind === "invitation" ? words.personalLink : words.signIn;
  const rtl = input.locale === "ar";
  const paragraphs = input.body
    .trim()
    .split(/\n{2,}/)
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px;line-height:1.6">${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`,
    )
    .join("");
  const missing = input.missing
    ? `<p style="margin:0 0 16px;line-height:1.6;color:#55504a">${escapeHtml(words.missing)} <strong>${escapeHtml(input.missing)}</strong></p>`
    : "";
  const heading = input.coupleNames
    ? `<p style="margin:0 0 24px;font-family:Georgia,serif;font-size:22px;color:#3d4a3c">${escapeHtml(input.coupleNames)}</p>`
    : "";
  const html = `<!doctype html><html lang="${input.locale === "ar-Latn" ? "ar" : input.locale}" dir="${rtl ? "rtl" : "ltr"}"><body style="margin:0;padding:24px;background:#f7f3ec;font-family:Arial,Helvetica,sans-serif;font-size:16px;color:#1f1d1a"><div style="max-width:560px;margin:0 auto;padding:32px;background:#fffdf9;border:1px solid #b9a678">${heading}${paragraphs}${missing}<p style="margin:28px 0 12px"><a href="${escapeHtml(input.link)}" style="display:inline-block;padding:14px 26px;background:#3d4a3c;color:#ffffff;text-decoration:none;border-radius:4px">${escapeHtml(button)}</a></p><p style="margin:0 0 24px;font-size:13px;line-height:1.5;color:#6b655d">${escapeHtml(note)}</p><p style="margin:0;padding-top:16px;border-top:1px solid #e6dfd0;font-size:12px;color:#8a837a">${escapeHtml(words.footer)}</p></div></body></html>`;
  const text = [
    input.coupleNames,
    input.body.trim(),
    input.missing ? `${words.missing} ${input.missing}` : "",
    `${button} : ${input.link}`,
    note,
    words.footer,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject: input.subject.trim(), html, text };
}

/** The sentence that names who is still awaited, in the reader's language. */
export function missingLine(locale: WeddingLocale, missing: string) {
  return `${copy[locale].missing} ${missing}`;
}

/**
 * A link that opens WhatsApp on the administrator's own phone or computer,
 * with the message already written: they only have to press Send.
 */
export function whatsappLink(number: string, text: string) {
  const digits = number.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : "";
}
