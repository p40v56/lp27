// The programme of the day: the moments shown on the illustrated timeline.
// A moment can also ask guests for a reply: it is then backed by a reply event,
// kept in step each time the programme is saved. The list lives in the private settings row, so it
// reaches a guest only after the invitation check.
import type { WeddingLocale } from "./wedding-copy";
import { validDate } from "./wedding-settings";

export const programmeArt = ["church", "toast", "chateau", "tiramisu", "dance"] as const;
export type ProgrammeArt = (typeof programmeArt)[number];

export type LocalText = Partial<Record<WeddingLocale, string>>;

export type ProgrammeMoment = {
  id: string;
  /** YYYY-MM-DD, or empty for the wedding day set in the settings. */
  date: string;
  /** HH:MM on the venue's clock, or empty. */
  time: string;
  title: LocalText;
  /** Formatted text, see rich-text.ts. */
  body: LocalText;
  /** Empty, "art:<name>" for a drawing of the site, or the path of an imported image. */
  image: string;
  /** Optional address, for a directions link. */
  address: string;
  /** Shown on the guests' timeline. */
  published: boolean;
  /** Guests are asked whether they will attend this moment. */
  rsvp: boolean;
  /** How this moment is called among the choices of the reply ("Dinner"); empty for its title. */
  replyName: LocalText;
  /** With the reply, guests choose their dish. */
  meal: boolean;
  /** The dancing: the song promise is offered only to guests who come to this moment. */
  dance: boolean;
  /** Guests can add this moment to their own calendar. */
  calendar: boolean;
  /** The reply event behind this moment, once the programme was saved with a reply asked. */
  eventId: string;
};

export const programmeLimit = 30;
export const momentTitleLimit = 120;
export const replyNameLimit = 40;
export const momentBodyLimit = 1000;
export const momentAddressLimit = 300;
export const programmeImageLimit = 5 * 1024 * 1024;

const locales: WeddingLocale[] = ["fr", "en", "ar", "ar-Latn"];
const idPattern = /^[A-Za-z0-9-]{1,40}$/;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const artPattern = new RegExp(`^art:(${programmeArt.join("|")})$`);
const filePattern = /^programme\/[0-9a-f-]{36}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const validMomentId = (value: string) => idPattern.test(value);
export const validMomentTime = (value: string) => value === "" || timePattern.test(value);
export const validEventId = (value: string) => value === "" || uuidPattern.test(value);
export const isProgrammeFile = (value: string) => filePattern.test(value);
export const validMomentImage = (value: string) =>
  value === "" || artPattern.test(value) || isProgrammeFile(value);

/** The five moments of the couple's programme, used until a list is saved. */
export const defaultProgramme: ProgrammeMoment[] = [
  {
    id: "ceremonie",
    date: "",
    time: "16:30",
    title: {
      fr: "Un grand OUI",
      en: "A big YES",
      ar: "نعم كبيرة",
      "ar-Latn": "Na3am kbire",
    },
    body: {
      fr: "Rendez-vous à l’église pour échanger nos vœux.",
      en: "Join us at the church as we exchange our vows.",
      ar: "منلتقى بالكنيسة لنتبادل عهودنا.",
      "ar-Latn": "Mnelta2a bel knise la netbedal 3ouhoudna.",
    },
    image: "art:church",
    address: "",
    published: true,
    rsvp: false,
    replyName: {},
    meal: true,
    dance: false,
    calendar: false,
    eventId: "",
  },
  {
    id: "cocktail",
    date: "",
    time: "18:30",
    title: { fr: "Cocktail", en: "Cocktail", ar: "كوكتيل", "ar-Latn": "Cocktail" },
    body: {
      fr: "Levons nos coupes aux jeunes mariés\u00a0!",
      en: "Let’s raise our glasses to the newlyweds!",
      ar: "منرفع كاساتنا للعرسان!",
      "ar-Latn": "Mnerfa3 kesetna lal 3ersen!",
    },
    image: "art:toast",
    address: "",
    published: true,
    rsvp: false,
    replyName: {},
    meal: true,
    dance: false,
    calendar: false,
    eventId: "",
  },
  {
    id: "diner",
    date: "",
    time: "20:30",
    title: {
      fr: "Repas assis",
      en: "Seated dinner",
      ar: "عشا عالطاولة",
      "ar-Latn": "3asha 3al tawle",
    },
    body: {
      fr: "À table pour un dîner tous ensemble.",
      en: "To the table for a dinner all together.",
      ar: "عالطاولة لعشا كلنا سوا.",
      "ar-Latn": "3al tawle la 3asha kelna sawa.",
    },
    image: "art:chateau",
    address: "",
    published: true,
    rsvp: false,
    replyName: {},
    meal: true,
    dance: false,
    calendar: false,
    eventId: "",
  },
  {
    id: "tiramisu",
    date: "",
    time: "22:30",
    title: {
      fr: "Tiramisu démonté",
      en: "Deconstructed tiramisu",
      ar: "تيراميسو",
      "ar-Latn": "Tiramisu",
    },
    body: {
      fr: "Place au cacao pour un dessert préparé sous vos yeux.",
      en: "Make way for the cocoa: a dessert prepared before your eyes.",
      ar: "وقت الكاكاو: حلو بيتحضّر قدام عيونكن.",
      "ar-Latn": "Wa2t el cacao: 7elo byet7addar eddem 3younkon.",
    },
    image: "art:tiramisu",
    address: "",
    published: true,
    rsvp: false,
    replyName: {},
    meal: true,
    dance: false,
    calendar: false,
    eventId: "",
  },
  {
    id: "soiree",
    date: "",
    time: "23:00",
    title: {
      fr: "Soirée dansante",
      en: "Dance party",
      ar: "سهرة ورقص",
      "ar-Latn": "Sahra w ra2s",
    },
    body: {
      fr: "On se retrouve sur la piste\u00a0!",
      en: "See you on the dance floor!",
      ar: "منتلاقى عالبيست!",
      "ar-Latn": "Mnetle2a 3al piste!",
    },
    image: "art:dance",
    address: "",
    published: true,
    rsvp: false,
    replyName: {},
    meal: true,
    dance: true,
    calendar: false,
    eventId: "",
  },
];

function localText(value: unknown, max: number): LocalText {
  const result: LocalText = {};
  if (!value || typeof value !== "object") return result;
  for (const locale of locales) {
    const text: unknown = Reflect.get(value, locale);
    if (typeof text === "string" && text) result[locale] = text.slice(0, max);
  }
  return result;
}

/**
 * Reads the saved programme. Before anything was ever saved, the five moments
 * above stand in; once a list is saved, even an empty one, it is used as it is.
 */
export function readProgramme(values: unknown): ProgrammeMoment[] {
  const saved: unknown =
    values && typeof values === "object" && !Array.isArray(values)
      ? Reflect.get(values, "programme")
      : undefined;
  if (!Array.isArray(saved)) return defaultProgramme;
  const seen = new Set<string>();
  const moments: ProgrammeMoment[] = [];
  for (const raw of saved.slice(0, programmeLimit) as unknown[]) {
    if (!raw || typeof raw !== "object") continue;
    const read = (key: string) => {
      const value: unknown = Reflect.get(raw, key);
      return typeof value === "string" ? value : "";
    };
    const id = read("id");
    if (!validMomentId(id) || seen.has(id)) continue;
    seen.add(id);
    const time = read("time");
    const image = read("image");
    moments.push({
      id,
      date: validDate(read("date")),
      time: validMomentTime(time) ? time : "",
      title: localText(Reflect.get(raw, "title"), momentTitleLimit),
      body: localText(Reflect.get(raw, "body"), momentBodyLimit),
      image: validMomentImage(image) ? image : "",
      address: read("address").trim().slice(0, momentAddressLimit),
      published: Reflect.get(raw, "published") !== false,
      rsvp: Reflect.get(raw, "rsvp") === true,
      replyName: localText(Reflect.get(raw, "replyName"), replyNameLimit),
      meal: Reflect.get(raw, "meal") !== false,
      // A programme saved before this choice existed keeps the proposed dance party as the dancing.
      dance:
        typeof Reflect.get(raw, "dance") === "boolean"
          ? Reflect.get(raw, "dance") === true
          : id === "soiree",
      calendar: Reflect.get(raw, "calendar") === true,
      eventId: uuidPattern.test(read("eventId")) ? read("eventId") : "",
    });
  }
  return moments;
}

/** Earliest first. A moment without a date is on the wedding day; one without a time closes its day. */
export function sortProgramme<T extends Pick<ProgrammeMoment, "date" | "time">>(
  moments: T[],
  weddingDate: string,
): T[] {
  const key = (moment: T) =>
    `${moment.date || weddingDate || "0000-00-00"}T${moment.time || "99:99"}`;
  return moments
    .map((moment, index) => ({ moment, index }))
    .sort((a, b) => key(a.moment).localeCompare(key(b.moment)) || a.index - b.index)
    .map((entry) => entry.moment);
}

/** 16h30 and 23h in French, 4:30 pm in English, 16:30 otherwise. */
export function formatMomentTime(time: string, locale: WeddingLocale) {
  if (!timePattern.test(time)) return "";
  const [hours = "00", minutes = "00"] = time.split(":");
  if (locale === "fr") return `${Number(hours)}h${minutes === "00" ? "" : minutes}`;
  if (locale === "en") {
    const hour = Number(hours);
    return `${hour % 12 || 12}${minutes === "00" ? "" : `:${minutes}`} ${hour < 12 ? "am" : "pm"}`;
  }
  return `${hours}:${minutes}`;
}

/** A new, empty moment for the administrators' form. */
export function emptyMoment(id: string): ProgrammeMoment {
  return {
    id,
    date: "",
    time: "",
    title: {},
    body: {},
    image: "",
    address: "",
    published: true,
    rsvp: false,
    replyName: {},
    meal: true,
    dance: false,
    calendar: false,
    eventId: "",
  };
}

/**
 * The short names a wedding programme usually needs, in the four languages of
 * the site. A short name typed in one language is found here by any of its
 * spellings and read in the others; the first spelling of each list is the one
 * written. Wording only: nothing here says anything about this wedding.
 */
const replyWords: Record<WeddingLocale, string[]>[] = [
  { fr: ["Église"], en: ["Church"], ar: ["الكنيسة", "كنيسة"], "ar-Latn": ["Knise", "El knise"] },
  {
    fr: ["Cérémonie"],
    en: ["Ceremony"],
    ar: ["المراسم", "مراسم"],
    "ar-Latn": ["El marasem", "Marasem"],
  },
  { fr: ["Messe"], en: ["Mass"], ar: ["القداس", "قداس"], "ar-Latn": ["El 2eddes", "2eddes"] },
  {
    fr: ["Mairie"],
    en: ["Town hall"],
    ar: ["البلدية", "بلدية"],
    "ar-Latn": ["El baladiyye", "Baladiyye"],
  },
  { fr: ["Cocktail"], en: ["Cocktail"], ar: ["كوكتيل"], "ar-Latn": ["Cocktail"] },
  {
    fr: ["Vin d’honneur", "Vin d'honneur"],
    en: ["Drinks reception"],
    ar: ["كوكتيل"],
    "ar-Latn": ["Cocktail"],
  },
  {
    fr: ["Réception"],
    en: ["Reception"],
    ar: ["الاستقبال", "استقبال"],
    "ar-Latn": ["El este2bel", "Este2bel"],
  },
  { fr: ["Repas"], en: ["Meal"], ar: ["الأكل", "أكل"], "ar-Latn": ["El akel", "Akel"] },
  {
    fr: ["Repas assis"],
    en: ["Seated dinner"],
    ar: ["عشا عالطاولة"],
    "ar-Latn": ["3asha 3al tawle"],
  },
  {
    fr: ["Dîner", "Diner"],
    en: ["Dinner"],
    ar: ["العشا", "عشا"],
    "ar-Latn": ["El 3asha", "3asha"],
  },
  { fr: ["Déjeuner"], en: ["Lunch"], ar: ["الغدا", "غدا"], "ar-Latn": ["El ghada", "Ghada"] },
  { fr: ["Brunch"], en: ["Brunch"], ar: ["برانش"], "ar-Latn": ["Brunch"] },
  { fr: ["Dessert"], en: ["Dessert"], ar: ["الحلو", "حلو"], "ar-Latn": ["El 7elo", "7elo"] },
  { fr: ["Gâteau"], en: ["Cake"], ar: ["الكاتو", "كاتو"], "ar-Latn": ["El gateau", "Gateau"] },
  {
    fr: ["Soirée", "Fête"],
    en: ["Party", "Evening party"],
    ar: ["السهرة", "سهرة"],
    "ar-Latn": ["El sahra", "Sahra"],
  },
  {
    fr: ["Soirée dansante"],
    en: ["Dance party", "Dancing"],
    ar: ["سهرة ورقص"],
    "ar-Latn": ["Sahra w ra2s"],
  },
];

// One spelling whatever its capitals, accents, apostrophe or leading article.
const spelling = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’`]/g, "'")
    .replace(/^(le |la |les |l'|the )/, "")
    .replace(/\s+/g, " ");

/** A short name in another language, when it is one of the usual words; empty otherwise. */
export function translateReplyName(name: string, to: WeddingLocale) {
  const wanted = spelling(name);
  if (!wanted) return "";
  const entry = replyWords.find((words) =>
    locales.some((locale) => words[locale].some((word) => spelling(word) === wanted)),
  );
  return entry ? entry[to][0] : "";
}

/**
 * What a moment is called among the choices of the reply, in each language.
 * Without a short name: its title. With one: the short name written for that
 * language; else the same word translated, when it is a usual one; else the
 * moment's title in that language; else the short name as it was typed.
 */
export function replyLabel(moment: Pick<ProgrammeMoment, "title" | "replyName">): LocalText {
  const own = (locale: WeddingLocale) => (moment.replyName[locale] ?? "").trim();
  const typed = locales.map(own).find(Boolean);
  if (!typed) return moment.title;
  return Object.fromEntries(
    locales.map((locale) => [
      locale,
      own(locale) ||
        translateReplyName(typed, locale) ||
        (moment.title[locale] ?? "").trim() ||
        typed,
    ]),
  ) as LocalText;
}
