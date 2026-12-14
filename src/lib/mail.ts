// What a guest receives by e-mail: the administrators' own words, in a plain
// frame, with one button. The words around them (the button, the note under
// it) follow the language of the person written to.
import type { WeddingLocale } from "./wedding-copy";
import { guestCopy } from "./guest-copy";
import { listNames } from "./invitation-design";

export type MailKind = "announcement" | "reminder" | "invitation" | "seating";

/** The pages of the guest space a message can open: the card, or one entry of its menu. */
export const linkPages = [
  "card",
  "itinerary",
  "replies",
  "dresscode",
  "travel",
  "playlist",
  "seating",
  "photos",
] as const;
export type LinkPage = (typeof linkPages)[number];
export const isLinkPage = (value: unknown): value is LinkPage =>
  typeof value === "string" && (linkPages as readonly string[]).includes(value);

/** The page a kind of message opens when none was chosen for it. */
export const kindPage = (kind: MailKind): LinkPage =>
  kind === "reminder" ? "replies" : kind === "seating" ? "seating" : "card";

/**
 * A send's kind as it is kept: the kind alone, or followed by the page chosen
 * for its link ("announcement@travel", "reminder@dresscode"). Without a page a
 * reminder opens the reply, the seating message the tables, any other the card.
 */
export function readSendKind(stored: string): { kind: MailKind; page: LinkPage } {
  const [name, chosen] = stored.split("@");
  const kind: MailKind =
    name === "reminder" || name === "invitation" || name === "seating" ? name : "announcement";
  return { kind, page: isLinkPage(chosen) ? chosen : kindPage(kind) };
}
export const writeSendKind = (kind: MailKind, page?: LinkPage) =>
  page && page !== kindPage(kind) ? `${kind}@${page}` : kind;

type MailCopy = {
  /** The button of an invitation, which carries the personal link. */
  openInvitation: string;
  /** The button of every other message, which opens the site's sign-in. */
  openSpace: string;
  /** A reminder, by case. {names} is the list of people, {places} the additional places. */
  awaitSelf: string;
  awaitSelfAndNames: string;
  awaitReceivedButNames: string;
  awaitNames: string;
  /** Puts the reader's own name before a sentence written to them. */
  awaitNamed: string;
  /** Added after the names of people who gave no way to write to them. */
  awaitNoContact: string;
  awaitOnePlace: string;
  awaitPlaces: string;
  /** A message that is not a reminder, written to someone who stands for others too. */
  forSelfAndNames: string;
  forNames: string;
  /** Added after the names of people who gave no way to write to them. */
  forNoContact: string;
  personalLink: string;
  signIn: string;
  footer: string;
  /** The small line above the name written large. */
  kicker: string;
  /** What stands before the couple's names, under the button. */
  signOff: string;
  /** The message that carries a sign-in code. */
  codeSubject: string;
  codeBody: string;
  codeExpires: string;
};

const copy: Record<WeddingLocale, MailCopy> = {
  fr: {
    openInvitation: "Ouvrir l’invitation",
    openSpace: "Ouvrir l’espace invités",
    awaitSelf: "Il nous manque encore votre réponse.",
    awaitSelfAndNames: "Il nous manque encore votre réponse, ainsi que celle de {names}.",
    awaitReceivedButNames:
      "Nous avons bien reçu votre réponse, merci ! Il nous manque encore celle de {names}.",
    awaitNames: "Il nous manque encore la réponse de {names}.",
    awaitNamed: "{reader}, {sentence}",
    awaitNoContact: "Nous n’avons pas de coordonnées pour leur écrire directement.",
    awaitOnePlace: "Il reste aussi une place supplémentaire à confirmer.",
    awaitPlaces: "Il reste aussi {places} places supplémentaires à confirmer.",
    forSelfAndNames: "Ce message s’adresse à vous ainsi qu’à {names}.",
    forNames: "Ce message s’adresse à {names}.",
    forNoContact:
      "Nous n’avons pas de coordonnées pour leur écrire directement : merci de le leur transmettre.",
    personalLink: "Votre lien est personnel. Merci de ne pas le partager.",
    signIn: "Connectez-vous avec l’adresse e-mail à laquelle ce message vous est envoyé.",
    footer: "Vous recevez ce message parce que vous êtes invité à notre mariage.",
    kicker: "Invitation au mariage",
    signOff: "À très bientôt,",
    codeSubject: "Votre code d’accès",
    codeBody: "Voici le code qui ouvre votre invitation :",
    codeExpires: "Ce code expire bientôt. Si vous ne l’avez pas demandé, ignorez ce message.",
  },
  en: {
    openInvitation: "Open the invitation",
    openSpace: "Open the guest space",
    awaitSelf: "We are still missing your reply.",
    awaitSelfAndNames: "We are still missing your reply, and that of {names}.",
    awaitReceivedButNames:
      "We have received your reply, thank you! We are still missing that of {names}.",
    awaitNames: "We are still missing the reply of {names}.",
    awaitNamed: "{reader}, {sentence}",
    awaitNoContact: "We have no contact details to write to them directly.",
    awaitOnePlace: "There is also one additional place to confirm.",
    awaitPlaces: "There are also {places} additional places to confirm.",
    forSelfAndNames: "This message is for you and for {names}.",
    forNames: "This message is for {names}.",
    forNoContact: "We have no contact details to write to them directly: please pass it on.",
    personalLink: "Your link is personal. Please do not share it.",
    signIn: "Sign in with the e-mail address this message was sent to.",
    footer: "You are receiving this message because you are invited to our wedding.",
    kicker: "Wedding invitation",
    signOff: "See you very soon,",
    codeSubject: "Your access code",
    codeBody: "Here is the code that opens your invitation:",
    codeExpires: "This code expires soon. If you did not ask for it, ignore this message.",
  },
  ar: {
    openInvitation: "افتحوا الدعوة",
    openSpace: "افتحوا مساحة المعازيم",
    awaitSelf: "بعدنا ناطرين جوابكن.",
    awaitSelfAndNames: "بعدنا ناطرين جوابكن، وكمان جواب {names}.",
    awaitReceivedButNames: "وصلنا جوابكن، شكراً! بعدنا ناطرين جواب {names}.",
    awaitNames: "بعدنا ناطرين جواب {names}.",
    awaitNamed: "{reader}، {sentence}",
    awaitNoContact: "ما عنّا طريقة نكتبلن مباشرة.",
    awaitOnePlace: "وبعد في مطرح إضافي واحد بدّو تأكيد.",
    awaitPlaces: "وبعد في {places} مطارح إضافية بدّا تأكيد.",
    forSelfAndNames: "هالرسالة إلكن وكمان لـ {names}.",
    forNames: "هالرسالة لـ {names}.",
    forNoContact: "ما عنّا طريقة نكتبلن مباشرة: يا ريت توصّلولن ياها.",
    personalLink: "هالرابط شخصي: ما تبعتوه لحدا.",
    signIn: "فوتوا بالإيميل يلّي وصلتكن عليه هالرسالة.",
    footer: "وصلتكن هالرسالة لأنكن معزومين عَ عرسنا.",
    kicker: "دعوة عَ العرس",
    signOff: "منشوفكن قريباً،",
    codeSubject: "كود الدخول",
    codeBody: "هيدا الكود يلّي بيفتح دعوتكن:",
    codeExpires: "هالكود بيخلص وقتو قريباً. إذا ما طلبتوه، تجاهلوا هالرسالة.",
  },
};

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Where a message sends its reader. With a personal link, straight to the page
 * meant, already signed in; without one, to the same page behind the sign-in.
 */
export function mailLink(page: LinkPage, origin: string, path?: string) {
  // path: what follows the site's address in a personal link ("invite/…/…" or "lien/…").
  if (path) return `${origin}/${path}${page === "card" ? "" : `#${page}`}`;
  return page === "card" ? `${origin}/` : `${origin}/reponse#${page}`;
}

/** Where a personal link lands once its reader is signed in, from what follows "#" in it. */
export function linkTarget(hash: string) {
  const page = hash.replace(/^#/, "");
  return isLinkPage(page) && page !== "card" ? `/reponse#${page}` : "/invitation";
}

/** What the button of a message says: the name of the page it opens, as the guest space writes it. */
export function linkLabel(page: LinkPage, locale: WeddingLocale) {
  const words = guestCopy[locale];
  const names: Record<LinkPage, string> = {
    card: copy[locale].openInvitation,
    itinerary: words.itinerary,
    replies: words.replies,
    dresscode: words.dressCode,
    travel: words.travel,
    playlist: words.playlist,
    seating: words.table,
    photos: words.photos,
  };
  return names[page];
}

/**
 * What a reminder still waits for, from the person it is written to.
 * self: that person's own reply. answered: that person has replied (said when
 * others are named). reader: that person's name, when the address is theirs
 * alone, so that every reminder names who it speaks of. names: other people of
 * the group. noContact: those people gave no way to write to them. places:
 * additional places still to confirm.
 */
export type Awaiting = {
  self: boolean;
  reader?: string;
  answered: boolean;
  names: string[];
  noContact: boolean;
  places: number;
};

export const awaitingPrefix = "Manque : ";
/** The same note for a message that is not a reminder: who it is meant for at this destination. */
export const concernsPrefix = "Pour : ";
const ownReply = "sa réponse";
const ownMessage = "cette personne";
const readerMark = / \[écrit à (.+?)\]/;
const repliedMark = " [a répondu]";
const noContactMark = " [sans coordonnées]";
const placesText = (places: number) => `${places} place(s) supplémentaire(s)`;

/** A reminder's case as one line the administrators can read, kept with each message. */
export function writeAwaiting(awaiting: Awaiting, about: "reply" | "message" = "reply") {
  return (
    (about === "reply" ? awaitingPrefix : concernsPrefix) +
    [
      awaiting.self ? (about === "reply" ? ownReply : ownMessage) : "",
      ...awaiting.names,
      awaiting.places ? placesText(awaiting.places) : "",
    ]
      .filter(Boolean)
      .join(", ") +
    (awaiting.answered ? repliedMark : "") +
    (awaiting.noContact ? noContactMark : "") +
    (awaiting.reader ? ` [écrit à ${awaiting.reader}]` : "")
  );
}

/** Reads that line back; null when a message carries none. */
export function readAwaiting(
  reason: string | null | undefined,
  about: "reply" | "message" = "reply",
): Awaiting | null {
  const prefix = about === "reply" ? awaitingPrefix : concernsPrefix;
  const at = (reason ?? "").indexOf(prefix);
  if (at < 0) return null;
  let rest = (reason ?? "").slice(at + prefix.length);
  const flag = (mark: string) => {
    const found = rest.includes(mark);
    rest = rest.replace(mark, "");
    return found;
  };
  const reader = readerMark.exec(rest)?.[1];
  rest = rest.replace(readerMark, "");
  const answered = flag(repliedMark);
  const noContact = flag(noContactMark);
  const awaiting: Awaiting = {
    self: false,
    ...(reader ? { reader } : {}),
    answered,
    names: [],
    noContact,
    places: 0,
  };
  for (const part of rest.split(", ").map((value) => value.trim())) {
    const places = /^(\d+) place\(s\) supplémentaire\(s\)$/.exec(part);
    if (!part) continue;
    if (part === ownReply || part === ownMessage) awaiting.self = true;
    else if (places) awaiting.places = Number(places[1]);
    else awaiting.names.push(part);
  }
  return awaiting;
}

/** The sentences that say, in the reader's language, which replies are still awaited. */
export function awaitingLine(locale: WeddingLocale, awaiting: Awaiting) {
  const words = copy[locale];
  const names = listNames(awaiting.names, locale);
  const lines: string[] = [];
  // A sentence that says "your reply" opens with the reader's name: no reminder leaves a name out.
  const named = (sentence: string) =>
    awaiting.reader
      ? words.awaitNamed
          .replace("{sentence}", () => sentence.charAt(0).toLocaleLowerCase() + sentence.slice(1))
          .replace("{reader}", () => awaiting.reader ?? "")
      : sentence;
  if (names)
    lines.push(
      awaiting.self
        ? named(words.awaitSelfAndNames.replace("{names}", names))
        : awaiting.answered
          ? named(words.awaitReceivedButNames.replace("{names}", names))
          : words.awaitNames.replace("{names}", names),
    );
  else if (awaiting.self) lines.push(named(words.awaitSelf));
  if (names && awaiting.noContact) lines.push(words.awaitNoContact);
  if (awaiting.places === 1) lines.push(words.awaitOnePlace);
  else if (awaiting.places > 1)
    lines.push(words.awaitPlaces.replace("{places}", String(awaiting.places)));
  return lines.join(" ");
}

/**
 * For a message that is not a reminder: the sentence that tells its reader who
 * else it is meant for, when they stand for people who cannot be written to.
 * Nothing when the message is for its reader alone.
 */
export function concernsLine(locale: WeddingLocale, awaiting: Awaiting) {
  const words = copy[locale];
  const names = listNames(awaiting.names, locale);
  if (!names) return "";
  const lines = [
    (awaiting.self ? words.forSelfAndNames : words.forNames).replace("{names}", () => names),
  ];
  if (awaiting.noContact) lines.push(words.forNoContact);
  return lines.join(" ");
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

/**
 * What stands above a message: "Mariage de …" with the couple's names, in the
 * reader's language. French writes "d’" before a vowel or a silent h.
 */
export function weddingOf(names: string, locale: WeddingLocale) {
  const couple = names.trim();
  if (!couple) return "";
  if (locale === "en") return `The wedding of ${couple}`;
  if (locale === "ar") return `عرس ${couple}`;
  return /^[aeiouyhàâäéèêëîïôöùûüœ]/i.test(couple) ? `Mariage d’${couple}` : `Mariage de ${couple}`;
}

/**
 * The words the site itself puts around a message, in the reader's language:
 * the small line above the name, what the button says, the words before the
 * signature, the note under it and the last line. A link that signs in names
 * the page it opens; a link to the card that does not sign in opens the guest
 * space, behind its sign-in.
 */
export function mailFrame(locale: WeddingLocale, page: LinkPage, personal: boolean) {
  const words = copy[locale];
  return {
    kicker: words.kicker,
    button: page === "card" && !personal ? words.openSpace : linkLabel(page, locale),
    signOff: words.signOff,
    note: personal ? words.personalLink : words.signIn,
    footer: words.footer,
  };
}

/** The words of the message that carries a sign-in code. */
export function codeMailWords(locale: WeddingLocale) {
  const words = copy[locale];
  return { subject: words.codeSubject, body: words.codeBody, expires: words.codeExpires };
}

const ink = "#2f3d30";
const green = "#2f4a3a";
const gold = "#b9a678";
const paper = "#fdfaf2";
const serif = "Georgia,'Times New Roman',serif";
const sans = "Arial,Helvetica,sans-serif";

/**
 * Every message of the site, in one design: a card in two framed parts of the
 * same height, 800 px wide. On the reader's side of reading, the text: a small
 * line, the name of the group written large, the message, its button, the
 * couple's signature and the note about the link. On the other side, the
 * illustration in an arch, on green, as wide as its frame. Without an
 * illustration the text stands alone. On a narrow screen the two parts follow
 * each other.
 */
export function composeMail(input: {
  kind: MailKind;
  subject: string;
  body: string;
  locale: WeddingLocale;
  /** Where the button leads; a message without a link has no button. */
  link?: string;
  /** The page the button opens: its name is what the button says. */
  page?: LinkPage;
  /** True when the link signs its reader in: the note under it asks not to share it. */
  personal?: boolean;
  /** For a reminder: the sentence that says which replies are still awaited. */
  missing?: string;
  /** The couple's names, from the settings: they sign the message. */
  coupleNames?: string;
  /** The name written large: the group the message is for. Without it, "Mariage de …". */
  title?: string;
  /** The address of the illustration shown beside the text. */
  image?: string;
  /** A sign-in code, written large in place of the button. */
  code?: string;
}) {
  const page = input.page ?? readSendKind(input.kind).page;
  const personal = input.personal ?? input.kind === "invitation";
  const { kicker, button, signOff, note, footer } = mailFrame(input.locale, page, personal);
  const rtl = input.locale === "ar";
  const couple = (input.coupleNames ?? "").trim();
  const title = (input.title ?? "").trim() || weddingOf(couple, input.locale);
  const link = input.code ? "" : (input.link ?? "");
  const code = input.code
    ? `<p style="margin:18px 0 20px;font-family:${sans};font-size:30px;font-weight:bold;letter-spacing:6px;color:${ink}" dir="ltr">${escapeHtml(input.code)}</p>`
    : "";
  const written = input.body
    .trim()
    .split(/\n{2,}/)
    .filter(Boolean);
  // A code stands right under the sentence that announces it, before anything else that is said.
  const paragraphs = written
    .map(
      (paragraph, index) =>
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#33302a">${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>${index === 0 ? code : ""}`,
    )
    .join("");
  const missing = input.missing
    ? `<p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#55504a">${escapeHtml(input.missing)}</p>`
    : "";
  const action = link
    ? `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:22px auto 20px"><tr><td style="border:1px solid ${gold};padding:3px"><a href="${escapeHtml(link)}" style="display:block;padding:12px 26px;background:${green};color:#ffffff;font-family:${serif};font-size:14px;font-weight:bold;text-decoration:none">${escapeHtml(button)}&nbsp;&nbsp;${rtl ? "←" : "→"}</a></td></tr></table>`
    : "";
  const signature = couple
    ? `<p style="margin:0;font-size:15px;font-style:italic;color:${ink}">${escapeHtml(signOff)}</p><p style="margin:2px 0 0;font-size:15px;color:${ink}">${escapeHtml(couple)}</p>`
    : "";
  const small = link ? note : "";
  const closing = small
    ? `<p style="margin:22px 0 0;padding-top:14px;border-top:1px solid #d9cba6;font-family:${sans};font-size:11px;line-height:1.5;color:#55504a">${escapeHtml(small)}</p>`
    : "";
  // The name is written smaller as it grows longer, so that it keeps to two lines.
  const titleSize = title.length <= 18 ? 44 : title.length <= 26 ? 36 : 30;
  const gap = (color: string) =>
    `<td class="lp-gap" width="12" style="width:12px;background:${color};font-size:0;line-height:0">&nbsp;</td>`;
  // The two framed parts are cells of one same row: each frame takes the whole height of the card.
  const text =
    `<td class="lp-col lp-text" ${input.image ? 'width="344" ' : ""}valign="middle" align="center" style="padding:26px 22px 20px;border:1px solid #d9cba6;background:${paper};text-align:center;font-family:${serif};color:${ink}">` +
    `<p style="margin:0 0 10px;font-size:11px;letter-spacing:5px;color:${gold}">&mdash;&nbsp;&#9670;&nbsp;&mdash;</p>` +
    `<p style="margin:0 0 12px;font-family:${sans};font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#6f6a55">${escapeHtml(kicker)}</p>` +
    (title
      ? `<p class="lp-title" style="margin:0 0 16px;font-size:${titleSize}px;line-height:1.05;color:${ink}">${escapeHtml(title)}</p>`
      : "") +
    `${paragraphs || code}${missing}${action}${signature}${closing}</td>`;
  const art = input.image
    ? `${gap(paper)}${gap(green)}` +
      `<td class="lp-col lp-art" width="408" valign="middle" align="center" style="padding:14px;border:1px solid ${gold};background:${green}">` +
      `<img src="${escapeHtml(input.image)}" alt="" width="378" style="display:block;width:100%;max-width:378px;height:auto;margin:0 auto;border:1px solid #c9b88a;border-radius:400px 400px 0 0">` +
      `</td>${gap(green)}`
    : gap(paper);
  const width = input.image ? 800 : 440;
  const edge = input.image
    ? `<tr class="lp-gap"><td colspan="3" height="12" style="height:12px;background:${paper};font-size:0;line-height:0">&nbsp;</td><td colspan="3" height="12" style="height:12px;background:${green};font-size:0;line-height:0">&nbsp;</td></tr>`
    : `<tr class="lp-gap"><td colspan="3" height="12" style="height:12px;background:${paper};font-size:0;line-height:0">&nbsp;</td></tr>`;
  const html =
    `<!doctype html><html lang="${input.locale}" dir="${rtl ? "rtl" : "ltr"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<style>@media (max-width:620px){.lp-gap{display:none!important}.lp-col{display:block!important;width:auto!important;margin:12px!important}.lp-art{margin-top:0!important}.lp-title{font-size:32px!important}}</style></head>` +
    `<body style="margin:0;padding:0;background:#efe9dd">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#efe9dd"><tr><td align="center" style="padding:24px 12px">` +
    `<table role="presentation" width="${width}" cellpadding="0" cellspacing="0" border="0" dir="${rtl ? "rtl" : "ltr"}" style="width:100%;max-width:${width}px;background:${paper};border-collapse:separate;border-spacing:0">${edge}<tr>${gap(paper)}${text}${art}</tr>${edge}</table>` +
    `<p style="margin:14px 0 0;font-family:${sans};font-size:11px;line-height:1.5;color:#8a837a">${escapeHtml(footer)}</p>` +
    `</td></tr></table></body></html>`;
  const plain = [
    kicker,
    title,
    ...(input.code ? [written[0] ?? "", input.code, ...written.slice(1)] : [input.body.trim()]),
    input.missing ?? "",
    link ? `${button} : ${link}` : "",
    couple ? `${signOff}\n${couple}` : "",
    small,
    footer,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject: input.subject.trim(), html, text: plain };
}

/**
 * A link that opens WhatsApp on the administrator's own phone or computer,
 * with the message already written: they only have to press Send.
 */
export function whatsappLink(number: string, text: string) {
  const digits = number.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : "";
}
