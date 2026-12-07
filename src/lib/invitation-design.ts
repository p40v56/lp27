// The design of the invitation card: an ordered list of blocks (the
// illustration, lines of text, thin rules, the reply link), each with its own
// look. The administrators arrange it; every guest sees it with the words that
// concern them put in place of the references (@Groupe, @Prenoms…).
// Wording only: names, date and venue come from the private settings.
import type { LocalText } from "./programme";
import type { WeddingLocale } from "./wedding-copy";
import { invitationDesignCopy } from "./invitation-design-copy";

export const cardFonts = {
  display: { label: "Cormorant Garamond (titres du site)", css: "var(--font-display)", load: "" },
  script: { label: "Great Vibes (manuscrite)", css: "'Great Vibes', cursive", load: "" },
  condensed: { label: "Oswald (étroite)", css: "var(--font-condensed)", load: "" },
  sans: { label: "Source Sans 3 (texte du site)", css: "'Source Sans 3', sans-serif", load: "" },
  playfair: {
    label: "Playfair Display",
    css: "'Playfair Display', serif",
    load: "Playfair+Display:ital,wght@0,400;0,700;1,400",
  },
  cinzel: {
    label: "Cinzel (capitales romaines)",
    css: "'Cinzel', serif",
    load: "Cinzel:wght@400;700",
  },
  lora: { label: "Lora", css: "'Lora', serif", load: "Lora:ital,wght@0,400;0,700;1,400" },
  montserrat: {
    label: "Montserrat",
    css: "'Montserrat', sans-serif",
    load: "Montserrat:ital,wght@0,400;0,600;1,400",
  },
  parisienne: {
    label: "Parisienne (manuscrite)",
    css: "'Parisienne', cursive",
    load: "Parisienne",
  },
  pinyon: {
    label: "Pinyon Script (manuscrite)",
    css: "'Pinyon Script', cursive",
    load: "Pinyon+Script",
  },
  dancing: {
    label: "Dancing Script (manuscrite)",
    css: "'Dancing Script', cursive",
    load: "Dancing+Script:wght@400;700",
  },
} as const;
export type CardFont = keyof typeof cardFonts;

export const cardColors = {
  ink: { label: "Encre", css: "var(--invitation-ink)" },
  gold: { label: "Or", css: "var(--stationery-gold)" },
  green: { label: "Vert", css: "var(--primary)" },
  muted: { label: "Gris", css: "var(--muted-foreground)" },
} as const;
export type CardColor = keyof typeof cardColors;

export type CardAlign = "start" | "center" | "end";

type Common = {
  id: string;
  /** Hidden blocks stay in the list, so they can be shown again. */
  visible: boolean;
  /** Space left above the block, in pixels. */
  space: number;
  align: CardAlign;
};
export type CardText = Common & {
  kind: "text";
  text: LocalText;
  font: CardFont;
  /** Size of the letters, in pixels. */
  size: number;
  color: CardColor;
  uppercase: boolean;
  italic: boolean;
  bold: boolean;
};
/** The illustration at the top of the card; width in percent of the card. */
export type CardImage = Common & { kind: "image"; width: number };
/** A thin line; width in pixels. */
export type CardRule = Common & { kind: "rule"; width: number };
/** The link that opens the guest space. Always shown: it is the way in. */
export type CardButton = Common & { kind: "button"; text: LocalText };
export type CardBlock = CardText | CardImage | CardRule | CardButton;
export type InvitationDesign = { blocks: CardBlock[] };

export const cardLimits = {
  blocks: 30,
  text: 300,
  size: [10, 96],
  space: [0, 120],
  imageWidth: [20, 100],
  ruleWidth: [20, 400],
} as const;

const locales: WeddingLocale[] = ["fr", "en", "ar", "ar-Latn"];
const each = (write: (locale: WeddingLocale) => string): LocalText =>
  Object.fromEntries(locales.map((locale) => [locale, write(locale)]));

/** The card as it was before it could be redesigned: the starting point, and what "reset" brings back. */
export function defaultInvitationDesign(): InvitationDesign {
  const words = invitationDesignCopy;
  const line = (
    id: string,
    text: LocalText,
    look: Partial<Omit<CardText, "id" | "kind" | "text">>,
  ): CardText => ({
    id,
    kind: "text",
    text,
    visible: true,
    space: 0,
    align: "center",
    font: "display",
    size: 16,
    color: "ink",
    uppercase: false,
    italic: false,
    bold: false,
    ...look,
  });
  return {
    blocks: [
      { id: "illustration", kind: "image", visible: true, space: 0, align: "center", width: 100 },
      line(
        "greeting",
        each((l) => `${words[l].dear} @Groupe`),
        { font: "script", size: 30, space: 18 },
      ),
      line(
        "title",
        each((l) => words[l].saveDate),
        { size: 25, uppercase: true, space: 18 },
      ),
      { id: "rule-1", kind: "rule", visible: true, space: 15, align: "center", width: 100 },
      line(
        "of",
        each((l) => words[l].weddingOf),
        { size: 15, uppercase: true, space: 15 },
      ),
      line(
        "couple",
        each(() => "@Maries"),
        { font: "script", size: 62, space: 8 },
      ),
      line(
        "date",
        each(() => "@Date"),
        { size: 27, uppercase: true, space: 8 },
      ),
      line(
        "venue",
        each(() => "@Lieu"),
        { size: 17, italic: true, space: 18 },
      ),
      { id: "rule-2", kind: "rule", visible: true, space: 18, align: "center", width: 100 },
      line(
        "deadline",
        each((l) => words[l].deadline.replace("{date}", "@DateLimite")),
        { size: 16, space: 15 },
      ),
      {
        id: "reply",
        kind: "button",
        visible: true,
        space: 10,
        align: "center",
        text: each((l) => words[l].rsvp),
      },
    ],
  };
}

const idPattern = /^[a-z0-9-]{1,40}$/;
const within = (value: unknown, [min, max]: readonly [number, number], fallback: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : fallback;
const get = (value: unknown, key: string): unknown =>
  value && typeof value === "object" ? Reflect.get(value, key) : undefined;

function readText(value: unknown): LocalText {
  const text: LocalText = {};
  for (const locale of locales) {
    const words = get(value, locale);
    if (typeof words === "string") text[locale] = words.slice(0, cardLimits.text);
  }
  return text;
}

/**
 * Reads a saved design, whatever state it is in: anything unreadable is left
 * out, and the card always ends up with exactly one illustration block and one
 * reply link. Nothing saved, or nothing usable, gives the original card.
 */
export function readInvitationDesign(value: unknown): InvitationDesign {
  const saved = get(value, "blocks");
  if (!Array.isArray(saved)) return defaultInvitationDesign();
  const blocks: CardBlock[] = [];
  const seen = new Set<string>();
  for (const raw of saved.slice(0, cardLimits.blocks)) {
    const id = get(raw, "id");
    const kind = get(raw, "kind");
    if (typeof id !== "string" || !idPattern.test(id) || seen.has(id)) continue;
    const align = get(raw, "align");
    const common: Common = {
      id,
      visible: get(raw, "visible") !== false,
      space: within(get(raw, "space"), cardLimits.space, 0),
      align: align === "start" || align === "end" ? align : "center",
    };
    if (kind === "text") {
      const font = get(raw, "font");
      const color = get(raw, "color");
      blocks.push({
        ...common,
        kind,
        text: readText(get(raw, "text")),
        font: typeof font === "string" && font in cardFonts ? (font as CardFont) : "display",
        size: within(get(raw, "size"), cardLimits.size, 16),
        color: typeof color === "string" && color in cardColors ? (color as CardColor) : "ink",
        uppercase: get(raw, "uppercase") === true,
        italic: get(raw, "italic") === true,
        bold: get(raw, "bold") === true,
      });
    } else if (kind === "image" && !blocks.some((b) => b.kind === "image"))
      blocks.push({
        ...common,
        kind,
        width: within(get(raw, "width"), cardLimits.imageWidth, 100),
      });
    else if (kind === "rule")
      blocks.push({ ...common, kind, width: within(get(raw, "width"), cardLimits.ruleWidth, 100) });
    else if (kind === "button" && !blocks.some((b) => b.kind === "button"))
      blocks.push({ ...common, kind, visible: true, text: readText(get(raw, "text")) });
    else continue;
    seen.add(id);
  }
  if (!blocks.length) return defaultInvitationDesign();
  const original = defaultInvitationDesign().blocks;
  const missing = (kind: CardBlock["kind"]) => !blocks.some((b) => b.kind === kind);
  const spare = (kind: CardBlock["kind"]) => {
    const block = original.find((b) => b.kind === kind);
    return block ? [{ ...block, id: seen.has(block.id) ? `${block.id}-2` : block.id }] : [];
  };
  return {
    blocks: [
      ...(missing("image") ? spare("image") : []),
      ...blocks,
      ...(missing("button") ? spare("button") : []),
    ],
  };
}

/** The design kept in the site's settings; the original card when none was saved. */
export const savedInvitationDesign = (settings: unknown) =>
  readInvitationDesign(get(settings, "invitation_design"));

/** The references an administrator can write in a line, and what each one becomes. */
export const cardTokens = [
  { token: "@Groupe", meaning: "le nom du groupe" },
  { token: "@Prenoms", meaning: "les prénoms de tout le groupe" },
  { token: "@Noms", meaning: "les noms complets de tout le groupe" },
  { token: "@Prenom", meaning: "le prénom de la personne connectée" },
  { token: "@Nom", meaning: "le nom complet de la personne connectée" },
  { token: "@Nombre", meaning: "le nombre de personnes invitées" },
  { token: "@Maries", meaning: "les prénoms des mariés" },
  { token: "@Date", meaning: "la date du mariage" },
  { token: "@Lieu", meaning: "le lieu" },
  { token: "@DateLimite", meaning: "la date limite de réponse" },
] as const;

/** What the references stand for, for one reader. An empty value means "not known yet". */
export type CardValues = {
  group: string;
  /** Full names of the people of the group, in the order they are listed. */
  people: string[];
  /** Full name of the person who is signed in. */
  reader: string;
  couple: string;
  date: string;
  venue: string;
  deadline: string;
};

const and: Record<WeddingLocale, string> = { fr: " et ", en: " and ", ar: " و", "ar-Latn": " w " };

/** "Camille", "Camille et Alex", "Camille, Alex et Sam": a list the way it is said. */
export function listNames(names: string[], locale: WeddingLocale) {
  const list = names.map((name) => name.trim()).filter(Boolean);
  if (list.length < 2) return list[0] ?? "";
  return `${list.slice(0, -1).join(locale === "ar" ? "، " : ", ")}${and[locale]}${list[list.length - 1]}`;
}

/** The first word of a name: "Camille" for "Camille Exemple". */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

const plain = (word: string) => word.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function tokenValue(name: string, values: CardValues, locale: WeddingLocale): string | undefined {
  switch (plain(name)) {
    case "groupe":
      return values.group;
    case "prenoms":
      return listNames(values.people.map(firstName), locale);
    case "noms":
      return listNames(values.people, locale);
    case "prenom":
      return firstName(values.reader);
    case "nom":
      return values.reader.trim();
    case "nombre":
      return values.people.length ? String(values.people.length) : "";
    case "maries":
      return values.couple;
    case "date":
      return values.date;
    case "lieu":
      return values.venue;
    case "datelimite":
      return values.deadline;
    default:
      return undefined;
  }
}

/**
 * Puts the reader's words in place of the references of a line. Accents and
 * capitals do not matter (@prénoms works like @Prenoms); a word after @ that is
 * not a reference is left as typed. Returns null when a reference has nothing
 * to show yet: the whole line is then left out, rather than shown with a hole.
 */
export function fillCardText(text: string, values: CardValues, locale: WeddingLocale) {
  let hole = false;
  const filled = text.replace(/@([\p{L}]+)/gu, (typed, name: string) => {
    const value = tokenValue(name, values, locale);
    if (value === undefined) return typed;
    if (!value) hole = true;
    return value;
  });
  return hole ? null : filled;
}

/** The words of a line for a reader's language, falling back on French, then on any language filled in. */
export function cardWords(text: LocalText, locale: WeddingLocale) {
  return text[locale] || text.fr || locales.map((key) => text[key]).find(Boolean) || "";
}

/** True when a line mentions the reply deadline: it leaves the card once the wedding day has come. */
export const mentionsDeadline = (text: string) => /@date\s?limite/i.test(plain(text));

/** The address that loads the fonts a design uses beyond those of the site; empty when none is needed. */
export function cardFontsLink(design: InvitationDesign) {
  const families = [
    ...new Set(
      design.blocks.flatMap((block) =>
        block.kind === "text" && block.visible && cardFonts[block.font].load
          ? [cardFonts[block.font].load]
          : [],
      ),
    ),
  ];
  return families.length
    ? `https://fonts.googleapis.com/css2?${families.map((family) => `family=${family}`).join("&")}&display=swap`
    : "";
}
