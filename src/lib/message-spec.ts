// What the administrators decide for a message: who it is for, in which words
// for each language, and which page its link opens. Kept apart from the code
// that sends, so that the page can count the people a message would reach
// while it is being written, with the very rules the server then applies.
import { kindPage, type LinkPage, type MailKind } from "./mail";
import { reminderReach, type ReminderInput } from "./reminders";
import type { WeddingLocale } from "./wedding-copy";

export const messageLocales = ["fr", "en", "ar"] as const satisfies WeddingLocale[];
const isLocale = (value: unknown): value is WeddingLocale =>
  typeof value === "string" && (messageLocales as readonly string[]).includes(value);

/** What a person's reply must look like for the message to be meant for them. */
export const replyFilters = ["any", "missing", "answered", "coming", "notComing"] as const;
export type ReplyFilter = (typeof replyFilters)[number];

export type Audience = {
  /** Everyone, the groups ticked, or the people ticked. */
  scope: "all" | "groups" | "guests";
  groups: string[];
  guests: string[];
  reply: ReplyFilter;
  /** One moment of the day, or "" for none in particular. */
  event: string;
  /** With a moment: those who said yes to it, or everyone invited to it. */
  eventMode: "attending" | "invited";
  /** The language of the group, or "" for every language. */
  language: WeddingLocale | "";
};

export const everyone: Audience = {
  scope: "all",
  groups: [],
  guests: [],
  reply: "any",
  event: "",
  eventMode: "attending",
  language: "",
};

export type MessageText = { subject: string; body: string };
/** The words of a message, one text per language it is written in. */
export type MessageTexts = Partial<Record<WeddingLocale, MessageText>>;

const written = (text: MessageText | undefined) => !!text?.body.trim();

/** The same as it arrives from a form: a language can be there and empty. */
type TypedTexts = { [L in WeddingLocale]?: MessageText | undefined };

/** The languages a message is really written in. */
export const writtenLocales = (texts: TypedTexts) =>
  messageLocales.filter((locale) => written(texts[locale]));

/**
 * The text a reader receives: the one written in their language, else the one
 * in the site's main language, else the first one written. A subject left
 * empty takes the subject of that fallback.
 */
export function textFor(
  texts: MessageTexts,
  locale: WeddingLocale,
  fallback: WeddingLocale,
): MessageText {
  const order = [locale, fallback, ...messageLocales];
  const body = order.map((l) => texts[l]).find(written);
  // A subject is borrowed only from a language that is really written.
  const subject =
    order
      .map((l) => texts[l])
      .filter(written)
      .map((text) => text?.subject.trim())
      .find(Boolean) ?? "";
  return { subject: body?.subject.trim() || subject, body: body?.body.trim() ?? "" };
}

/** A reminder is a message meant for those whose reply is missing: it then says what is missing. */
export const audienceKind = (audience: Audience): MailKind =>
  audience.reply === "missing" ? "reminder" : "announcement";

// ---- How a message is kept ----------------------------------------------------
// A send has a subject and a body, both plain text. A message written here keeps
// its subject in the site's main language there, and in the body one JSON
// document with every text and the audience. A body that is not such a document
// is a message from before: one text, sent as it is.

const storedMark = '{"v":2,';

export type StoredMessage = { texts: MessageTexts; audience: Audience; page?: LinkPage };

export function writeStoredMessage(texts: MessageTexts, audience: Audience) {
  const kept: MessageTexts = {};
  for (const locale of writtenLocales(texts)) {
    const text = texts[locale];
    if (text) kept[locale] = { subject: text.subject.trim(), body: text.body.trim() };
  }
  return `${storedMark}${JSON.stringify({ texts: kept, audience }).slice(1)}`;
}

const strings = (value: unknown, limit: number) =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string").slice(0, limit)
    : [];

/** Reads an audience from anything: what is not understood falls back to "everyone". */
export function readAudience(value: unknown): Audience {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const scope = raw["scope"] === "groups" || raw["scope"] === "guests" ? raw["scope"] : "all";
  const reply = replyFilters.find((filter) => filter === raw["reply"]) ?? "any";
  return {
    scope,
    groups: strings(raw["groups"], 2000),
    guests: strings(raw["guests"], 5000),
    reply,
    event: typeof raw["event"] === "string" ? raw["event"] : "",
    eventMode: raw["eventMode"] === "invited" ? "invited" : "attending",
    language: isLocale(raw["language"]) ? raw["language"] : "",
  };
}

/** The texts and audience kept in a send's body; null for a message from before. */
export function readStoredMessage(body: string): StoredMessage | null {
  if (!body.startsWith(storedMark)) return null;
  try {
    const raw = JSON.parse(body) as Record<string, unknown>;
    const texts: MessageTexts = {};
    const saved = raw["texts"];
    if (saved && typeof saved === "object")
      for (const locale of messageLocales) {
        const text = (saved as Record<string, unknown>)[locale];
        if (!text || typeof text !== "object") continue;
        const { subject, body: words } = text as Record<string, unknown>;
        if (typeof words === "string" && words.trim())
          texts[locale] = { subject: typeof subject === "string" ? subject : "", body: words };
      }
    if (!writtenLocales(texts).length) return null;
    return { texts, audience: readAudience(raw["audience"]) };
  } catch {
    return null;
  }
}

/** The words of a send as the history shows them: the text in the main language. */
export function sendText(
  send: { subject: string; body: string },
  locale: WeddingLocale,
  fallback: WeddingLocale,
): MessageText {
  const stored = readStoredMessage(send.body);
  return stored ? textFor(stored.texts, locale, fallback) : send;
}

// ---- Who a message is meant for ------------------------------------------------

export type AudienceData = {
  groups: { id: string; preferred_language: string }[];
  guests: { id: string; group_id: string }[];
  /** Only the moments that are published count. */
  events: { id: string }[];
  eligibility: { guest_id: string; event_id: string }[];
  responses: { guest_id: string; event_id: string; attending: boolean | null }[];
  slots: { group_id: string; state: string; guest_id: string | null }[];
};

export type AudienceGroup = { groupId: string; guestIds: string[]; places: number };

/**
 * The people a message is meant for, group by group. A person whose additional
 * place was declined is nobody; a reply is missing while one published moment
 * the person is invited to has no answer. For "reply missing", a group's
 * additional places still to confirm are counted too: they have no name yet, so
 * they are said to whoever stands for the group. Choosing people one by one
 * leaves those places out.
 */
export function audiencePeople(audience: Audience, data: AudienceData): AudienceGroup[] {
  const published = new Set(data.events.map((event) => event.id));
  const eligible = data.eligibility.filter((e) => published.has(e.event_id));
  const answer = (guestId: string, eventId: string) =>
    data.responses.find(
      (r) => r.guest_id === guestId && r.event_id === eventId && r.attending !== null,
    );
  const wanted = (guestId: string) => {
    const moments = eligible.filter((e) => e.guest_id === guestId);
    const answers = moments.map((e) => answer(guestId, e.event_id));
    const complete = moments.length > 0 && answers.every(Boolean);
    const coming = answers.some((r) => r?.attending === true);
    if (audience.reply === "missing" && answers.every(Boolean)) return false;
    if (audience.reply === "answered" && !complete) return false;
    if (audience.reply === "coming" && !coming) return false;
    if (audience.reply === "notComing" && (!complete || coming)) return false;
    if (audience.event) {
      if (!moments.some((e) => e.event_id === audience.event)) return false;
      if (audience.eventMode === "attending" && answer(guestId, audience.event)?.attending !== true)
        return false;
    }
    return true;
  };
  const found: AudienceGroup[] = [];
  for (const group of data.groups) {
    if (audience.scope === "groups" && !audience.groups.includes(group.id)) continue;
    if (audience.language && group.preferred_language !== audience.language) continue;
    const slots = data.slots.filter((slot) => slot.group_id === group.id);
    const guestIds = data.guests
      .filter(
        (guest) =>
          guest.group_id === group.id &&
          !slots.some((slot) => slot.guest_id === guest.id && slot.state === "declined") &&
          (audience.scope !== "guests" || audience.guests.includes(guest.id)) &&
          wanted(guest.id),
      )
      .map((guest) => guest.id);
    const places =
      audience.reply === "missing" && audience.scope !== "guests" && !audience.event
        ? slots.filter((slot) => slot.state === "unanswered").length
        : 0;
    if (guestIds.length || places) found.push({ groupId: group.id, guestIds, places });
  }
  return found;
}

export type AudienceReach = {
  /** How many people the message is meant for. */
  people: number;
  /** Those who are written to at an address or a number of their own. */
  direct: string[];
  /** Those said by name to the person who stands for their group. */
  relayed: string[];
  /** Those nobody can be written to for: no way of their own, and no recipient in their group. */
  unreachable: string[];
  /** Additional places still to confirm, said to whoever stands for the group. */
  places: number;
};

/**
 * The same people, sorted by how the message gets to them: written to
 * directly, said to the first recipient of their group, or out of reach.
 * Returns the rows to write to as well, so that the server and the page share
 * one way of working it out.
 */
export function audienceReach(
  people: AudienceGroup[],
  input: Omit<ReminderInput, "missing">,
): AudienceReach & { rows: ReturnType<typeof reminderReach>["rows"] } {
  const { rows, direct, relayed, unreachable } = reminderReach({ ...input, missing: people });
  return {
    rows,
    people: people.reduce((count, group) => count + group.guestIds.length, 0),
    direct,
    relayed,
    unreachable,
    places: people.reduce((count, group) => count + group.places, 0),
  };
}

/**
 * The language a message takes at one destination: that of the recipient who
 * signs in with this address, else that of the group the address or number
 * belongs to, else the site's main language.
 */
export function destinationLocale(
  channel: string,
  destination: string,
  data: {
    recipients: { group_id: string; sign_in_email: string; preferred_language: string | null }[];
    contacts: { group_id: string; channel: string; destination: string }[];
    guests?: { group_id: string; email: string; whatsapp: string }[];
    groups: { id: string; preferred_language: string | null }[];
  },
  fallback: WeddingLocale,
): WeddingLocale {
  const low = (value: string | null | undefined) => (value ?? "").toLowerCase();
  const recipient =
    channel === "email"
      ? data.recipients.find((r) => low(r.sign_in_email) === low(destination))
      : undefined;
  const groupId =
    recipient?.group_id ??
    data.contacts.find((c) => c.channel === channel && low(c.destination) === low(destination))
      ?.group_id ??
    data.guests?.find(
      (g) => low(channel === "email" ? g.email : g.whatsapp) === low(destination) && !!destination,
    )?.group_id;
  const group = data.groups.find((g) => g.id === groupId);
  return [recipient?.preferred_language, group?.preferred_language].find(isLocale) ?? fallback;
}

// ---- A series of reminders before the reply deadline ---------------------------

/** The days typed by the administrators ("30, 14, 7"): whole days, each once, the furthest first. */
export function seriesDays(typed: string) {
  const days = typed
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map(Number)
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 365);
  return [...new Set(days)].sort((a, b) => b - a).slice(0, 6);
}

/**
 * When each reminder of a series leaves: so many days before the deadline, at
 * the time chosen on this device's clock. A date that is already past, or less
 * than a minute away, is left out and counted.
 */
export function seriesDates(deadline: string, days: number[], time: string, now: Date) {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(deadline);
  const clock = /^(\d{2}):(\d{2})$/.exec(time);
  if (!day || !clock) return { dates: [] as { days: number; at: Date }[], past: 0 };
  const all = days.map((before) => ({
    days: before,
    at: new Date(
      Number(day[1]),
      Number(day[2]) - 1,
      Number(day[3]) - before,
      Number(clock[1]),
      Number(clock[2]),
    ),
  }));
  const dates = all.filter((date) => date.at.getTime() >= now.getTime() + 60_000);
  return { dates, past: all.length - dates.length };
}

const replyWords: Record<ReplyFilter, string> = {
  any: "",
  missing: "réponse manquante",
  answered: "réponse complète",
  coming: "viennent",
  notComing: "ne viennent pas",
};
const languageWords: Record<WeddingLocale, string> = {
  fr: "français",
  en: "anglais",
  ar: "arabe",
};
export const languageWord = (locale: WeddingLocale) => languageWords[locale];

/** An audience in a few French words, for the history: "Tous les invités · réponse manquante". */
export function audienceSummary(audience: Audience, eventName: (id: string) => string) {
  const who =
    audience.scope === "groups"
      ? `${audience.groups.length} groupe(s) choisi(s)`
      : audience.scope === "guests"
        ? `${audience.guests.length} personne(s) choisie(s)`
        : "Tous les invités";
  const moment = audience.event
    ? `${audience.eventMode === "invited" ? "invités à" : "présents à"} : ${eventName(audience.event) || "un moment"}`
    : "";
  return [
    who,
    replyWords[audience.reply],
    moment,
    audience.language ? `groupes en ${languageWords[audience.language]}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * What is written down for a message as it was composed, or the reason it
 * cannot be: its subject in the site's main language (for WhatsApp alone, the
 * start of its text), every text and the audience in the body, and its kind
 * with the page its button opens.
 */
export function composedRow(
  data: {
    audience: Audience;
    texts: TypedTexts;
    channels: ("email" | "whatsapp")[];
    page: LinkPage;
  },
  main: WeddingLocale,
) {
  const texts: MessageTexts = {};
  for (const locale of writtenLocales(data.texts)) {
    const text = data.texts[locale];
    if (text) texts[locale] = text;
  }
  if (!writtenLocales(texts).length)
    throw new Error("Écrivez le message dans au moins une langue.");
  const { subject, body } = textFor(texts, main, main);
  if (data.channels.includes("email") && !subject) throw new Error("Indiquez l’objet de l’e-mail.");
  if (data.audience.scope === "groups" && !data.audience.groups.length)
    throw new Error("Choisissez au moins un groupe.");
  if (data.audience.scope === "guests" && !data.audience.guests.length)
    throw new Error("Choisissez au moins une personne.");
  const kind = audienceKind(data.audience);
  return {
    texts,
    row: {
      subject: subject || body.slice(0, 80),
      body: writeStoredMessage(texts, data.audience),
      kind: data.page === kindPage(kind) ? kind : `${kind}@${data.page}`,
      channels: data.channels,
    },
  };
}
