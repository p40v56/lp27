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
};

const copy: Record<WeddingLocale, MailCopy> = {
  fr: {
    openInvitation: "Ouvrir mon invitation",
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
    personalLink: "Ce lien est personnel : merci de ne pas le transférer.",
    signIn: "Connectez-vous avec l’adresse e-mail à laquelle ce message vous est envoyé.",
    footer: "Vous recevez ce message parce que vous êtes invité à notre mariage.",
  },
  en: {
    openInvitation: "Open my invitation",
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
    personalLink: "This link is personal: please do not forward it.",
    signIn: "Sign in with the e-mail address this message was sent to.",
    footer: "You are receiving this message because you are invited to our wedding.",
  },
  ar: {
    openInvitation: "افتحوا دعوتي",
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
  },
  "ar-Latn": {
    openInvitation: "Fta7o da3wti",
    openSpace: "Fta7o masa7et el ma3azim",
    awaitSelf: "Ba3dna natrin jwebkon.",
    awaitSelfAndNames: "Ba3dna natrin jwebkon, w kamen jweb {names}.",
    awaitReceivedButNames: "Wosolna jwebkon, shukran! Ba3dna natrin jweb {names}.",
    awaitNames: "Ba3dna natrin jweb {names}.",
    awaitNamed: "{reader}, {sentence}",
    awaitNoContact: "Ma 3anna tari2a nektoblon mbeshara.",
    awaitOnePlace: "W ba3d fi matra7 idafe wa7ad baddo ta2kid.",
    awaitPlaces: "W ba3d fi {places} matare7 idafiyye badda ta2kid.",
    forSelfAndNames: "Hal risele elkon w kamen la {names}.",
    forNames: "Hal risele la {names}.",
    forNoContact: "Ma 3anna tari2a nektoblon mbeshara: ya ret twasslouwlon yeha.",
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

/**
 * Where a message sends its reader. With a personal link, straight to the page
 * meant, already signed in; without one, to the same page behind the sign-in.
 */
export function mailLink(page: LinkPage, origin: string, token?: string) {
  if (token) return `${origin}/lien/${token}${page === "card" ? "" : `#${page}`}`;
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
  if (locale === "ar-Latn") return `3ers ${couple}`;
  return /^[aeiouyhàâäéèêëîïôöùûüœ]/i.test(couple) ? `Mariage d’${couple}` : `Mariage de ${couple}`;
}

/**
 * The words the site itself puts around a message, in the reader's language:
 * what the button says, the note under it and the last line. A link that signs
 * in names the page it opens; a link to the card that does not sign in opens
 * the guest space, behind its sign-in.
 */
export function mailFrame(locale: WeddingLocale, page: LinkPage, personal: boolean) {
  const words = copy[locale];
  return {
    button: page === "card" && !personal ? words.openSpace : linkLabel(page, locale),
    note: personal ? words.personalLink : words.signIn,
    footer: words.footer,
  };
}

export function composeMail(input: {
  kind: MailKind;
  subject: string;
  body: string;
  locale: WeddingLocale;
  link: string;
  /** The page the button opens: its name is what the button says. */
  page?: LinkPage;
  /** True when the link signs its reader in: the note under it asks not to forward it. */
  personal?: boolean;
  /** For a reminder: the sentence that says which replies are still awaited. */
  missing?: string;
  /** The couple's names, from the settings: the message opens with "Mariage de …". */
  coupleNames?: string;
}) {
  const page = input.page ?? readSendKind(input.kind).page;
  const personal = input.personal ?? input.kind === "invitation";
  const { button, note, footer } = mailFrame(input.locale, page, personal);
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
    ? `<p style="margin:0 0 16px;line-height:1.6;color:#55504a">${escapeHtml(input.missing)}</p>`
    : "";
  const title = weddingOf(input.coupleNames ?? "", input.locale);
  const heading = title
    ? `<p style="margin:0 0 24px;font-family:Georgia,serif;font-size:22px;color:#3d4a3c">${escapeHtml(title)}</p>`
    : "";
  const html = `<!doctype html><html lang="${input.locale === "ar-Latn" ? "ar" : input.locale}" dir="${rtl ? "rtl" : "ltr"}"><body style="margin:0;padding:24px;background:#f7f3ec;font-family:Arial,Helvetica,sans-serif;font-size:16px;color:#1f1d1a"><div style="max-width:560px;margin:0 auto;padding:32px;background:#fffdf9;border:1px solid #b9a678">${heading}${paragraphs}${missing}<p style="margin:28px 0 12px"><a href="${escapeHtml(input.link)}" style="display:inline-block;padding:14px 26px;background:#3d4a3c;color:#ffffff;text-decoration:none;border-radius:4px">${escapeHtml(button)}</a></p><p style="margin:0 0 24px;font-size:13px;line-height:1.5;color:#6b655d">${escapeHtml(note)}</p><p style="margin:0;padding-top:16px;border-top:1px solid #e6dfd0;font-size:12px;color:#8a837a">${escapeHtml(footer)}</p></div></body></html>`;
  const text = [
    title,
    input.body.trim(),
    input.missing ?? "",
    `${button} : ${input.link}`,
    note,
    footer,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject: input.subject.trim(), html, text };
}

/**
 * A link that opens WhatsApp on the administrator's own phone or computer,
 * with the message already written: they only have to press Send.
 */
export function whatsappLink(number: string, text: string) {
  const digits = number.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : "";
}
