// Two pages of the guest space that the administrators fill in themselves:
// "Travel and stay" (the places of the day, and where to sleep) and the dress
// code. Both live in the private settings row, like the programme, so they
// reach a guest only after the invitation check. Every field is optional: what
// is left empty is simply not shown.
import type { WeddingLocale } from "./wedding-copy";
import type { LocalText } from "./programme";

export const standings = ["standard", "elevated", "luxe"] as const;
export type Standing = (typeof standings)[number];

export type Place = {
  id: string;
  /** What the place is for, written above its name: "Ceremony", "Reception". */
  label: LocalText;
  name: LocalText;
  address: string;
  /** Times to know: doors, ceremony, last shuttle… */
  schedule: LocalText;
  parking: LocalText;
  /** Formatted text, see rich-text.ts. */
  notes: LocalText;
  /** Empty, or the path of an imported picture. */
  image: string;
};

export type Stay = {
  id: string;
  name: string;
  image: string;
  website: string;
  address: string;
  standing: Standing | "";
  /** Indicative price for one night, as the couple writes it: "120 €", "from 90 €". */
  price: string;
  /** How many rooms or lodgings are available, as written: "12", "8 rooms". */
  rooms: string;
  notes: LocalText;
  /** Minutes by car to the arrival place, typed by the couple; 0 leaves it to the computed drive. */
  driveMinutes: number;
};

export type Travel = {
  intro: LocalText;
  places: Place[];
  stays: Stay[];
  /** The place the drive from each lodging is worked out to; empty: the last place with an address. */
  driveTo: string;
  /** The heading of that column, as the couple wants it: "By car to the château". */
  driveLabel: LocalText;
  /**
   * True once the administrators switched on the lookup of drives by the public
   * OpenStreetMap services. Off until they choose it, and theirs to switch off.
   */
  driveAuto: boolean;
};

/**
 * The drives worked out from the addresses, kept apart from the page the
 * administrators edit: for each lodging the minutes and the pair of addresses
 * they stand for, and where each address was found, so that an address is
 * looked up once. An address that was not found is kept as null.
 */
export type Drives = {
  stays: Record<string, { minutes: number; key: string }>;
  geo: Record<string, [number, number] | null>;
};

export type DressCode = {
  published: boolean;
  /** One line under the title: "Evening wear, colour welcome!" */
  tagline: LocalText;
  /** What holds for every outfit, on a band across the page. Formatted text. */
  note: LocalText;
  /** Formatted texts of the two cards. */
  her: LocalText;
  him: LocalText;
  /** Formatted text, free, under the cards. */
  body: LocalText;
  /** "art:dresscode" for the drawing that comes with the site, or imported pictures. */
  images: string[];
};

export const placeLimit = 12;
export const stayLimit = 40;
export const dressImageLimit = 6;
export const pageTextLimit = 3000;
export const shortTextLimit = 300;

const locales: WeddingLocale[] = ["fr", "en", "ar", "ar-Latn"];
const idPattern = /^[A-Za-z0-9-]{1,40}$/;
const filePattern = /^(programme|travel|dresscode|seating)\/[0-9a-f-]{36}$/;

/** A picture imported by the administrators, kept in the private storage. */
export const isSiteFile = (value: string) => filePattern.test(value);
export const validPageId = (value: string) => idPattern.test(value);
export const validTravelImage = (value: string) =>
  value === "" ||
  /^art:(church|toast|chateau|tiramisu|dance)$/.test(value) ||
  (/^travel\//.test(value) && isSiteFile(value));
export const validDressImage = (value: string) =>
  value === "art:dresscode" || (/^dresscode\//.test(value) && isSiteFile(value));
export const validStanding = (value: string): value is Standing | "" =>
  value === "" || (standings as readonly string[]).includes(value);

/** Only ordinary web addresses are kept as a lodging's website. */
export function validWebsite(value: string) {
  if (value === "") return true;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && value.length <= 300;
  } catch {
    return false;
  }
}

/** The dress code the couple wrote, used until the page is saved for the first time. */
export const defaultDressCode: DressCode = {
  published: true,
  tagline: {
    fr: "Tenue de soirée, couleur bienvenue !",
    en: "Evening wear, colour welcome!",
    ar: "تياب سهرة، والألوان أهلا وسهلا فيها!",
    "ar-Latn": "Tyeb sahra, wel alwen ahla w sahla fiya!",
  },
  note: {
    fr: "Pour toutes les tenues : merci de laisser les motifs fleuris de côté.",
    en: "For every outfit: please leave floral prints aside.",
    ar: "لكل التياب: منتمنّى تتركوا النقشات المورّدة عجنب.",
    "ar-Latn": "La kel el tyeb: mnetmanna tetreko el na2shet el mwarrade 3a janab.",
  },
  her: {
    fr: "Robe longue de soirée et talons.\n\nEn pantalon : tailleur ou ensemble de soirée avec une veste assortie, courte ou façon tunique.",
    en: "Long evening dress and heels.\n\nIn trousers: a tailored suit or an evening set with a matching jacket, short or tunic-style.",
    ar: "فستان سهرة طويل وكعب.\n\nبالبنطلون: تايور أو طقم سهرة مع جاكيت من نفس القماش، قصيرة أو على شكل تونيك.",
    "ar-Latn":
      "Fostan sahra tawil w ka3eb.\n\nBel bantalon: tailleur aw ta2em sahra ma3 jacket men nafs el 2mesh, 2asire aw 3a shakel tunique.",
  },
  him: {
    fr: "Smoking ou costume deux ou trois pièces, avec une chemise et des chaussures de ville.",
    en: "Tuxedo or a two- or three-piece suit, with a shirt and dress shoes.",
    ar: "سموكن أو بدلة قطعتين أو تلاتة، مع قميص وصبّاط كلاسيك.",
    "ar-Latn": "Smoking aw badle 2et3ten aw tlete, ma3 2amis w sabbat classique.",
  },
  body: {},
  images: ["art:dresscode"],
};

/**
 * A dress code saved before it had cards was one text, its paragraphs opening
 * with a word in bold: "<b>Pour elles</b> - …". Read here into the cards: the
 * first such paragraph is hers, the second his, the third the note for every
 * outfit (which keeps its opening words); a paragraph without one, at the top,
 * is the line under the title. A text that has no such paragraph stays whole.
 */
export function splitDressBody(
  body: string,
): Pick<
  Record<"tagline" | "note" | "her" | "him" | "body", string>,
  "tagline" | "note" | "her" | "him" | "body"
> {
  const parts = body
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean);
  const lead = /^<b>([^<]{1,60})<\/b>\s*[-–—:]\s*/;
  const labelled = parts.filter((part) => lead.test(part));
  if (labelled.length < 2) return { tagline: "", note: "", her: "", him: "", body };
  const plain = parts.filter((part) => !lead.test(part));
  const [her = "", him = "", note = "", ...others] = labelled;
  const capital = (value: string) => value.charAt(0).toLocaleUpperCase() + value.slice(1);
  return {
    tagline: plain[0] ?? "",
    her: capital(her.replace(lead, "")),
    him: capital(him.replace(lead, "")),
    note: note
      ? `${lead.exec(note)?.[1] ?? ""} : ${note.replace(lead, "").replace(/^./, (c) => c.toLocaleLowerCase())}`
      : "",
    body: [...plain.slice(1), ...others].join("\n\n"),
  };
}

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
function text(value: unknown, max: number) {
  return typeof value === "string" ? value.slice(0, max) : "";
}
function localText(value: unknown, max: number): LocalText {
  const source = object(value);
  const result: LocalText = {};
  if (!source) return result;
  for (const locale of locales) {
    const written = text(source[locale], max);
    if (written) result[locale] = written;
  }
  return result;
}
function list(value: unknown, limit: number) {
  const seen = new Set<string>();
  return (Array.isArray(value) ? value : [])
    .slice(0, limit)
    .map(object)
    .filter((item): item is Record<string, unknown> => {
      const id = item ? text(item["id"], 60) : "";
      if (!item || !validPageId(id) || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
}

/** The longest drive the couple can type: ten hours. */
export const driveMinutesLimit = 600;
const typedMinutes = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) && value > 0 && value <= driveMinutesLimit
    ? value
    : 0;

/** Reads the saved "Travel and stay" page; nothing saved means an empty page. */
export function readTravel(values: unknown): Travel {
  const saved = object(object(values)?.["travel"]);
  if (!saved)
    return { intro: {}, places: [], stays: [], driveTo: "", driveLabel: {}, driveAuto: false };
  const driveTo = text(saved["driveTo"], 40);
  return {
    driveTo: validPageId(driveTo) ? driveTo : "",
    driveLabel: localText(saved["driveLabel"], shortTextLimit),
    driveAuto: saved["driveAuto"] === true,
    intro: localText(saved["intro"], pageTextLimit),
    places: list(saved["places"], placeLimit).map((raw) => {
      const image = text(raw["image"], 60);
      return {
        id: text(raw["id"], 40),
        label: localText(raw["label"], shortTextLimit),
        name: localText(raw["name"], shortTextLimit),
        address: text(raw["address"], shortTextLimit).trim(),
        schedule: localText(raw["schedule"], shortTextLimit),
        parking: localText(raw["parking"], shortTextLimit),
        notes: localText(raw["notes"], pageTextLimit),
        image: validTravelImage(image) ? image : "",
      };
    }),
    stays: list(saved["stays"], stayLimit).map((raw) => {
      const image = text(raw["image"], 60);
      const website = text(raw["website"], 300).trim();
      const standing = text(raw["standing"], 20);
      return {
        id: text(raw["id"], 40),
        name: text(raw["name"], shortTextLimit).trim(),
        image: validTravelImage(image) ? image : "",
        website: validWebsite(website) ? website : "",
        address: text(raw["address"], shortTextLimit).trim(),
        standing: validStanding(standing) ? standing : "",
        price: text(raw["price"], 60).trim(),
        rooms: text(raw["rooms"], 60).trim(),
        notes: localText(raw["notes"], pageTextLimit),
        driveMinutes: typedMinutes(raw["driveMinutes"]),
      };
    }),
  };
}

/** The place the drives lead to: the one chosen if it has an address, else the last place that has one. */
export function driveDestination(travel: Pick<Travel, "places" | "driveTo">) {
  const withAddress = travel.places.filter((place) => place.address);
  return withAddress.find((place) => place.id === travel.driveTo) ?? withAddress.at(-1);
}

/** What a number of minutes stands for: these two addresses, in this order. */
export const driveKey = (from: string, to: string) => `${from.trim()}\n${to.trim()}`;

/** Reads what was worked out from the addresses; anything that is not a drive or a position is left out. */
export function readDrives(values: unknown): Drives {
  const saved = object(object(values)?.["travel_drives"]);
  const drives: Drives = { stays: {}, geo: {} };
  for (const [id, raw] of Object.entries(object(saved?.["stays"]) ?? {}).slice(0, stayLimit)) {
    const entry = object(raw);
    const minutes = Number(entry?.["minutes"]);
    const key = text(entry?.["key"], 2 * shortTextLimit + 1);
    if (validPageId(id) && key && Number.isInteger(minutes) && minutes >= 0 && minutes <= 6000)
      drives.stays[id] = { minutes, key };
  }
  for (const [address, raw] of Object.entries(object(saved?.["geo"]) ?? {}).slice(
    0,
    stayLimit + placeLimit,
  )) {
    if (!address || address.length > shortTextLimit) continue;
    if (raw === null) drives.geo[address] = null;
    else if (
      Array.isArray(raw) &&
      raw.length === 2 &&
      raw.every((n) => typeof n === "number" && Number.isFinite(n)) &&
      Math.abs(raw[0]) <= 90 &&
      Math.abs(raw[1]) <= 180
    )
      drives.geo[address] = [raw[0], raw[1]];
  }
  return drives;
}

/** The minutes worked out for a lodging, when they stand for these very addresses; else 0. */
export function computedDrive(
  stay: Pick<Stay, "id" | "address">,
  destination: Pick<Place, "address"> | undefined,
  drives: Drives,
) {
  const known = drives.stays[stay.id];
  return destination && stay.address && known?.key === driveKey(stay.address, destination.address)
    ? known.minutes
    : 0;
}

/** The minutes by car a guest reads for a lodging: what the couple typed, else what was worked out; else 0. */
export function stayDrive(
  stay: Pick<Stay, "id" | "address" | "driveMinutes">,
  destination: Pick<Place, "address"> | undefined,
  drives: Drives,
) {
  return stay.driveMinutes > 0 ? stay.driveMinutes : computedDrive(stay, destination, drives);
}

/** True when a drive shown to guests comes from the OpenStreetMap services, which must then be credited. */
export function drivesCredited(
  travel: Pick<Travel, "places" | "stays" | "driveTo">,
  drives: Drives,
) {
  const destination = driveDestination(travel);
  return travel.stays.some(
    (stay) => !stay.driveMinutes && computedDrive(stay, destination, drives) > 0,
  );
}

/** Minutes as a guest reads them: "12 min", "1 h 05". */
export function driveText(minutes: number, locale: WeddingLocale) {
  if (minutes <= 0) return "";
  const hours = Math.floor(minutes / 60);
  const rest = String(minutes % 60);
  if (locale === "ar") return hours ? `${hours} س ${rest.padStart(2, "0")} د` : `${rest} دقيقة`;
  return hours ? `${hours} h ${rest.padStart(2, "0")}` : `${rest} min`;
}

/** True when the page has anything to show to guests. */
export function hasTravel(travel: { intro: LocalText; places: unknown[]; stays: unknown[] }) {
  return (
    Object.keys(travel.intro).length > 0 || travel.places.length > 0 || travel.stays.length > 0
  );
}

/**
 * An example page, proposed to the administrators as a start: the two places of
 * the day and four lodgings showing what each field looks like. Everything in it
 * is invented and meant to be replaced; it holds no real name, address or price,
 * and guests never see it unless the administrators save it.
 */
export function travelTemplate(): Travel {
  const stay = (id: string, name: string, values: Partial<Stay>): Stay => ({
    id,
    name,
    image: "",
    website: "",
    address: "",
    standing: "",
    price: "",
    rooms: "",
    notes: {},
    driveMinutes: 0,
    ...values,
  });
  return {
    driveTo: "chateau",
    driveLabel: {},
    driveAuto: false,
    intro: {
      fr: "Tout se passe à quelques minutes de route. Voici les <b>lieux de la journée</b> et nos adresses préférées pour dormir sur place.",
    },
    places: [
      {
        id: "eglise",
        label: { fr: "Cérémonie", en: "Ceremony", ar: "المراسم", "ar-Latn": "El marasem" },
        name: { fr: "L’église", en: "The church", ar: "الكنيسة", "ar-Latn": "El knise" },
        address: "Place de l’Église, 00000 Votre ville",
        schedule: { fr: "Cérémonie à 16h30, portes ouvertes dès 16h" },
        parking: { fr: "Parking gratuit de 40 places à 100 m" },
        notes: {},
        image: "art:church",
      },
      {
        id: "chateau",
        label: { fr: "Réception", en: "Reception", ar: "الاستقبال", "ar-Latn": "El este2bel" },
        name: { fr: "Le château", en: "The château", ar: "القصر", "ar-Latn": "El 2aser" },
        address: "Allée du Château, 00000 Votre ville",
        schedule: { fr: "Cocktail à 18h30, fin de soirée à 4h" },
        parking: { fr: "Parking surveillé dans le parc" },
        notes: { fr: "Navette retour vers les hôtels à <b>1h</b> et <b>3h</b>." },
        image: "art:chateau",
      },
    ],
    stays: [
      stay("exemple-hotel", "Hôtel du Parc", {
        standing: "luxe",
        price: "220 €",
        rooms: "12 chambres",
        website: "https://www.example.com",
        address: "2 rue du Parc, 00000 Votre ville",
        notes: { fr: "Code « MARIAGE » pour le tarif préférentiel." },
      }),
      stay("exemple-auberge", "Auberge des Roches", {
        standing: "elevated",
        price: "140 €",
        rooms: "8",
        website: "https://www.example.com",
      }),
      stay("exemple-gite", "Gîte du Moulin", {
        standing: "standard",
        price: "85 €",
        address: "Chemin du Moulin, 00000 Votre ville",
      }),
      stay("exemple-chambres", "Chambres d’hôtes Les Tilleuls", {}),
    ],
  };
}

/** Reads the saved dress code; before the first save, the couple's own text and drawing. */
export function readDressCode(values: unknown): DressCode {
  const saved = object(object(values)?.["dress_code"]);
  if (!saved) return defaultDressCode;
  const images = (Array.isArray(saved["images"]) ? saved["images"] : [])
    .filter((image): image is string => typeof image === "string" && validDressImage(image))
    .filter((image, index, all) => all.indexOf(image) === index)
    .slice(0, dressImageLimit);
  const published = saved["published"] !== false;
  const body = localText(saved["body"], pageTextLimit);
  // Saved before the page had cards: its one text is read into them, language by language.
  if (!["tagline", "note", "her", "him"].some((key) => key in saved)) {
    const page: DressCode = {
      published,
      tagline: {},
      note: {},
      her: {},
      him: {},
      body: {},
      images,
    };
    for (const locale of locales) {
      const parts = splitDressBody(body[locale] ?? "");
      for (const key of ["tagline", "note", "her", "him", "body"] as const)
        if (parts[key]) page[key][locale] = parts[key];
    }
    return page;
  }
  return {
    published,
    tagline: localText(saved["tagline"], shortTextLimit),
    note: localText(saved["note"], shortTextLimit),
    her: localText(saved["her"], pageTextLimit),
    him: localText(saved["him"], pageTextLimit),
    body,
    images,
  };
}
