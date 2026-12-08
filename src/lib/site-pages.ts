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
};

export type Travel = { intro: LocalText; places: Place[]; stays: Stay[] };

export type DressCode = {
  published: boolean;
  /** Formatted text. */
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
  body: {
    fr:
      "Pour notre mariage, sortez vos plus belles tenues de soirée. La couleur est la bienvenue !\n\n" +
      "<b>Pour elles</b> - Robe longue de soirée et talons. Si vous préférez le pantalon, optez pour un tailleur ou un ensemble de soirée avec pantalon et veste assortie, courte ou façon tunique.\n\n" +
      "<b>Pour eux</b> - Smoking ou costume habillé, deux ou trois pièces, avec une chemise et des chaussures de ville.\n\n" +
      "<b>Pour toutes les tenues</b> - Merci de laisser les motifs fleuris de côté.",
    en:
      "For our wedding, bring out your finest evening wear. Colour is welcome!\n\n" +
      "<b>For her</b> - Long evening dress and heels. If you prefer trousers, choose a tailored suit or an evening set with trousers and a matching jacket, short or tunic-style.\n\n" +
      "<b>For him</b> - Tuxedo or formal suit, two or three pieces, with a shirt and dress shoes.\n\n" +
      "<b>For every outfit</b> - Please leave floral prints aside.",
    ar:
      "لعرسنا، طلّعوا أحلى تياب السهرة عندكن. الألوان أهلا وسهلا فيها!\n\n" +
      "<b>للصبايا</b> - فستان سهرة طويل وكعب. إذا بتفضّلوا البنطلون، اختاروا تايور أو طقم سهرة ببنطلون وجاكيت من نفس القماش، قصيرة أو على شكل تونيك.\n\n" +
      "<b>للشباب</b> - سموكن أو بدلة رسمية، قطعتين أو تلاتة، مع قميص وصبّاط كلاسيك.\n\n" +
      "<b>لكل التياب</b> - منتمنّى تتركوا النقشات المورّدة عجنب.",
    "ar-Latn":
      "La 3ersna, tal3o a7la tyeb el sahra 3andkon. El alwen ahla w sahla fiya!\n\n" +
      "<b>Lal sabaya</b> - Fostan sahra tawil w ka3eb. Eza betfaddlo el bantalon, ekhtaro tailleur aw ta2em sahra b bantalon w jacket men nafs el 2mesh, 2asire aw 3a shakel tunique.\n\n" +
      "<b>Lal shabeb</b> - Smoking aw badle rasmiye, 2et3ten aw tlete, ma3 2amis w sabbat classique.\n\n" +
      "<b>La kel el tyeb</b> - Mnetmanna tetreko el na2shet el mwarrade 3a janab.",
  },
  images: ["art:dresscode"],
};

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

/** Reads the saved "Travel and stay" page; nothing saved means an empty page. */
export function readTravel(values: unknown): Travel {
  const saved = object(object(values)?.["travel"]);
  if (!saved) return { intro: {}, places: [], stays: [] };
  return {
    intro: localText(saved["intro"], pageTextLimit),
    places: list(saved["places"], placeLimit).map((raw) => {
      const image = text(raw["image"], 60);
      return {
        id: text(raw["id"], 40),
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
      };
    }),
  };
}

/** True when the page has anything to show to guests. */
export function hasTravel(travel: Travel) {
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
    ...values,
  });
  return {
    intro: {
      fr: "Tout se passe à quelques minutes de route. Voici les <b>lieux de la journée</b> et nos adresses préférées pour dormir sur place.",
    },
    places: [
      {
        id: "eglise",
        name: { fr: "L’église", en: "The church", ar: "الكنيسة", "ar-Latn": "El knise" },
        address: "Place de l’Église, 00000 Votre ville",
        schedule: { fr: "Cérémonie à 16h30, portes ouvertes dès 16h" },
        parking: { fr: "Parking gratuit de 40 places à 100 m" },
        notes: {},
        image: "art:church",
      },
      {
        id: "chateau",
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
  return {
    published: saved["published"] !== false,
    body: localText(saved["body"], pageTextLimit),
    images: (Array.isArray(saved["images"]) ? saved["images"] : [])
      .filter((image): image is string => typeof image === "string" && validDressImage(image))
      .filter((image, index, all) => all.indexOf(image) === index)
      .slice(0, dressImageLimit),
  };
}
