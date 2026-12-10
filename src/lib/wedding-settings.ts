// Browser-safe helpers for the private wedding settings.
// The values themselves (names, date, venue, deadline) live in the protected
// settings row and reach the browser only through invitation-checked server
// functions, so they never ship in public pages or in the code bundle.
import type { WeddingLocale } from "./wedding-copy";

export type WeddingDayMode = "auto" | "on" | "off";

export type WeddingSettings = {
  coupleNames: string;
  weddingDate: string;
  weddingVenue: string;
  weddingTimeZone: string;
  rsvpDeadline: string;
  songCutoff: string;
  mealOptions: string[];
  songRequired: boolean;
  rsvpOpen: boolean;
  seatingPublished: boolean;
  seatingDate: string;
  weddingDayMode: WeddingDayMode;
  defaultLanguage: WeddingLocale;
  /** The address guests' e-mails are sent from, on the domain verified with the mail service. */
  senderEmail: string;
  senderName: string;
  /** True once a test e-mail left from that address. */
  senderVerified: boolean;
  /** Real e-mails to guests are allowed; off, every message stays a simulation. */
  sendingEnabled: boolean;
  /** Guests may ask for a sign-in code by e-mail. */
  accessEmailEnabled: boolean;
  /** The site's public address, kept for messages that leave when nobody has the site open. */
  siteOrigin: string;
  /** Name of the message template approved by WhatsApp, the same name in every language. */
  whatsappTemplate: string;
  /** For each language of the site, the language code the template was approved under. */
  whatsappLanguages: Record<WeddingLocale, string>;
  /** True once a test WhatsApp message left with that template. */
  whatsappVerified: boolean;
  /** WhatsApp messages leave on their own; off, an administrator writes them by hand. */
  whatsappEnabled: boolean;
  /**
   * Name of the authentication template approved by WhatsApp, the one that carries a
   * sign-in code. Another template than the one of the messages: WhatsApp accepts a
   * code only in a template of its "authentication" category.
   */
  codeTemplate: string;
  /** Guests and administrators may ask for their sign-in code on WhatsApp. */
  phoneCodes: boolean;
  /** A test code went out with the code template: until then, no code is sent by phone. */
  codeVerified: boolean;
  /** For each administrator's account, the number their sign-in code may be sent to. */
  adminPhones: Record<string, string>;
  /**
   * Administrators confirm their sign-in with a second step (a code from an
   * authenticator app). On unless it was switched off on purpose.
   */
  adminTwoStep: boolean;
  /**
   * A message sent to an address or a number a group gave for one of its members opens
   * the group's space without sign-in, like a message to a sign-in address. On unless
   * switched off: such a link gives the group's access to whoever holds that address.
   */
  contactLinks: boolean;
};

/** A template name as WhatsApp accepts it: lower-case letters, digits and underscores. */
export function validTemplateName(value: unknown) {
  return typeof value === "string" && /^[a-z0-9_]{1,512}$/.test(value) ? value : "";
}

/** A template language code such as "fr", "en_US" or "ar". */
export function validTemplateLanguage(value: unknown) {
  return typeof value === "string" && /^[a-z]{2,3}(_[A-Z]{2})?$/.test(value) ? value : "";
}

const siteLocales: WeddingLocale[] = ["fr", "en", "ar", "ar-Latn"];

function templateLanguages(value: unknown): Record<WeddingLocale, string> {
  const source: Record<string, unknown> =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const read = (key: WeddingLocale, fallback: string) =>
    key in source ? validTemplateLanguage(source[key]) : fallback;
  return {
    fr: read("fr", "fr"),
    en: read("en", "en"),
    ar: read("ar", "ar"),
    "ar-Latn": read("ar-Latn", ""),
  };
}

/**
 * The template language to use for a reader: their own, else the site's
 * default language, else the first one filled in.
 */
export function templateLanguageFor(
  settings: Pick<WeddingSettings, "whatsappLanguages" | "defaultLanguage">,
  locale: WeddingLocale,
) {
  return (
    settings.whatsappLanguages[locale] ||
    settings.whatsappLanguages[settings.defaultLanguage] ||
    siteLocales.map((key) => settings.whatsappLanguages[key]).find(Boolean) ||
    ""
  );
}

/** Account → number, keeping only what reads as an account id and an international number. */
function phoneBook(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(
      (entry): entry is [string, string] =>
        /^[0-9a-f-]{36}$/i.test(entry[0]) &&
        typeof entry[1] === "string" &&
        /^\+\d{6,15}$/.test(entry[1]),
    ),
  );
}

/** A dish can carry a full menu line; a reply stores at most this many characters. */
export const mealNameLimit = 200;
export const mealCountLimit = 20;

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar date written YYYY-MM-DD; anything else, including 30 February, is refused. */
export function validDate(value: unknown) {
  if (typeof value !== "string" || !isoDate.test(value)) return "";
  const [year = 0, month = 0, day = 0] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? value
    : "";
}

function text(value: unknown, max = 300) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function locale(value: unknown): WeddingLocale {
  return value === "en" || value === "ar" || value === "ar-Latn" ? value : "fr";
}

/** Reads the free-form settings row into a complete, typed object. */
export function readSettings(values: unknown): WeddingSettings {
  const source: Record<string, unknown> =
    values && typeof values === "object" && !Array.isArray(values)
      ? (values as Record<string, unknown>)
      : {};
  const mode = source["wedding_day_mode"];
  const meals = source["meal_options"];
  return {
    coupleNames: text(source["couple_names"], 120),
    weddingDate: validDate(source["wedding_date"]),
    weddingVenue: text(source["wedding_venue"]),
    weddingTimeZone: validTimeZone(text(source["wedding_time_zone"], 80)) || "Europe/Paris",
    rsvpDeadline: validDate(source["rsvp_deadline"]),
    songCutoff: text(source["song_cutoff"], 40),
    mealOptions: Array.isArray(meals)
      ? meals
          .map((meal) => text(meal, mealNameLimit))
          .filter(Boolean)
          .slice(0, mealCountLimit)
      : [],
    songRequired: source["song_required"] === true,
    rsvpOpen: source["rsvp_enabled"] !== false,
    seatingPublished: source["seating_published"] === true,
    seatingDate: text(source["seating_date"], 100),
    // Older settings only stored a manual on switch.
    weddingDayMode:
      mode === "on" || mode === "off" || mode === "auto"
        ? mode
        : source["wedding_day"] === true
          ? "on"
          : "auto",
    defaultLanguage: locale(source["default_language"]),
    senderEmail: text(source["sender_email"], 200),
    senderName: text(source["sender_name"], 80),
    senderVerified: source["sender_verified"] === true,
    sendingEnabled: source["sending_enabled"] === true,
    accessEmailEnabled: source["access_email_enabled"] === true,
    siteOrigin: text(source["site_origin"], 200),
    whatsappTemplate: validTemplateName(source["whatsapp_template"]),
    whatsappLanguages: templateLanguages(source["whatsapp_languages"]),
    whatsappVerified: source["whatsapp_verified"] === true,
    whatsappEnabled: source["whatsapp_enabled"] === true,
    codeTemplate: validTemplateName(source["whatsapp_code_template"]),
    phoneCodes: source["phone_codes_enabled"] === true,
    codeVerified: source["whatsapp_code_verified"] === true,
    adminPhones: phoneBook(source["admin_phones"]),
    adminTwoStep: source["admin_two_step"] !== false,
    contactLinks: source["contact_links"] !== false,
  };
}

export function validTimeZone(zone: string) {
  if (!zone) return "";
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return zone;
  } catch {
    return "";
  }
}

/** Calendar date (YYYY-MM-DD) of an instant, as read on a clock in the given time zone. */
export function dateInZone(instant: Date, zone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: validTimeZone(zone) || "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

/**
 * Wedding-day mode: forced on or off by hand, otherwise on for the whole
 * wedding date as lived in the venue's time zone.
 */
export function isWeddingDay(
  settings: Pick<WeddingSettings, "weddingDayMode" | "weddingDate" | "weddingTimeZone">,
  now = new Date(),
) {
  if (settings.weddingDayMode === "on") return true;
  if (settings.weddingDayMode === "off" || !settings.weddingDate) return false;
  return dateInZone(now, settings.weddingTimeZone) === settings.weddingDate;
}

const lebaneseMonths = [
  "kanoun el tene",
  "shbat",
  "adar",
  "nisan",
  "ayyar",
  "7zayran",
  "tammouz",
  "ab",
  "ayloul",
  "tishrin el awal",
  "tishrin el tene",
  "kanoun el awal",
];

const lebaneseWeekdays = ["el Ahad", "el Tanein", "el Talata", "el Arbaa", "el Khamis", "el Jemaa", "el Sabt"];

/**
 * Writes a stored YYYY-MM-DD date the way each language reads it.
 * withWeekday: the day of the week comes first, as on the invitation card.
 */
export function formatWeddingDate(date: string, language: WeddingLocale, withWeekday = false) {
  if (!validDate(date)) return "";
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const when = new Date(Date.UTC(year, month - 1, day));
  if (language === "ar-Latn") return `${withWeekday ? `${lebaneseWeekdays[when.getUTCDay()] ?? ""} ` : ""}${day} ${lebaneseMonths[month - 1] ?? ""} ${year}`;
  const tag = language === "ar" ? "ar-LB" : language === "en" ? "en-GB" : "fr-FR";
  const text = new Intl.DateTimeFormat(tag, {
    ...(withWeekday ? { weekday: "long" as const } : {}),
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(when);
  return withWeekday && language === "fr" ? text.replace(/(^|\s)(\p{Ll})/gu, (_, sp: string, c: string) => sp + c.toUpperCase()) : text;
}

function offsetAt(instant: number, zone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(instant));
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return (
    Date.UTC(pick("year"), pick("month") - 1, pick("day"), pick("hour"), pick("minute")) -
    Math.floor(instant / 60000) * 60000
  );
}

/** Turns a wall-clock time typed for the venue ("2030-05-18T16:00") into the exact instant. */
export function zonedTimeToInstant(local: string, zone: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  const safeZone = validTimeZone(zone);
  if (!match || !safeZone) return null;
  const [, year, month, day, hour, minute] = match.map(Number);
  const wall = Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1, hour ?? 0, minute ?? 0);
  let instant = wall - offsetAt(wall, safeZone);
  // A second pass settles times that fall next to a daylight-saving change.
  instant = wall - offsetAt(instant, safeZone);
  return new Date(instant).toISOString();
}

/** The reverse: the venue's wall-clock time of a stored instant, for a datetime-local field. */
export function instantToZonedTime(instant: string | null, zone: string) {
  const safeZone = validTimeZone(zone);
  if (!instant || !safeZone) return "";
  const time = new Date(instant).getTime();
  if (Number.isNaN(time)) return "";
  return new Date(time + offsetAt(time, safeZone)).toISOString().slice(0, 16);
}
