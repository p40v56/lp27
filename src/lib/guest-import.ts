// The guest list as a spreadsheet: which columns are read, what each line
// becomes, and what stops a file from being imported. Nothing is written here;
// the page shows these lines first and applies them once they are confirmed.
import { parsePhoneNumberFromString } from "libphonenumber-js";
import type { WeddingLocale } from "./wedding-copy";

export const importColumns = [
  "Groupe",
  "Chef de famille",
  "Nom",
  "Langue (FR, EN, AR)",
  "Email",
  "Whatsapp",
] as const;

type Column = "group" | "chef" | "name" | "language" | "email" | "whatsapp" | "id" | "slots";

/** One spelling whatever the capitals, the accents and what stands between brackets. */
export const foldText = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\([^)]*\)/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const headers: Record<string, Column> = {
  groupe: "group",
  group: "group",
  famille: "group",
  "chef de famille": "chef",
  chef: "chef",
  nom: "name",
  name: "name",
  invite: "name",
  langue: "language",
  language: "language",
  email: "email",
  "e-mail": "email",
  mail: "email",
  whatsapp: "whatsapp",
  telephone: "whatsapp",
  phone: "whatsapp",
  id: "id",
  identifiant: "id",
  plus_ones: "slots",
  "places supplementaires": "slots",
};

const languages: Record<string, WeddingLocale> = {
  fr: "fr",
  francais: "fr",
  french: "fr",
  en: "en",
  anglais: "en",
  english: "en",
  ar: "ar",
  arabe: "ar",
  arabic: "ar",
};

const yes = ["x", "oui", "yes", "1", "true", "vrai", "chef", "o", "y", "✓", "✔"];

/**
 * A number as the site keeps it ("+33612345678"), or empty when it is not one.
 * A spreadsheet drops the "+" of a number it reads as a figure: digits alone
 * that do not start with 0 are read as a number with its country code.
 */
export function importNumber(value: string) {
  const raw = value.trim();
  if (!raw) return "";
  const compact = raw.replace(/[\s.\-()]/g, "");
  const written = compact.startsWith("00")
    ? `+${compact.slice(2)}`
    : /^[1-9]\d{7,14}$/.test(compact)
      ? `+${compact}`
      : compact;
  if (!written.startsWith("+")) return "";
  const phone = parsePhoneNumberFromString(written);
  return phone?.isValid() ? phone.number : "";
}

export type ImportLine = {
  /** The guest this line updates; empty for a new guest. */
  id: string;
  group: string;
  /** The group this line goes to when it already exists. */
  groupId: string;
  name: string;
  chef: boolean;
  /** The access this line's head of family takes over; empty when the group has none yet. */
  chefId: string;
  email: string;
  whatsapp: string;
  locale: WeddingLocale;
  slots: number;
  error: string;
};

type Current = {
  groups: { id: string; display_name: string; preferred_language: string }[];
  guests: { id: string; group_id: string; name: string; is_plus_one?: boolean }[];
  recipients: {
    id: string;
    group_id: string;
    name: string;
    sign_in_email: string;
    recipient_slot: number;
    revoked_at: string | null;
  }[];
};

/**
 * The lines of a guest list (first line: the names of the columns) as what an
 * import would do. A line with an error stops the whole import.
 */
export function readGuestImport(
  rows: string[][],
  current: Current,
  defaultLanguage: WeddingLocale = "fr",
): { lines: ImportLine[]; problem: string } {
  const [head = [], ...body] = rows;
  const columns = head.map((title) => headers[foldText(title)]);
  if (!columns.includes("group") || !columns.includes("name"))
    return {
      lines: [],
      problem: "Colonnes « Groupe » et « Nom » introuvables sur la première ligne.",
    };
  const cell = (row: string[], column: Column) => {
    const at = columns.indexOf(column);
    return at < 0 ? "" : (row[at] ?? "").trim();
  };
  const filled = body.filter((row) => row.some((value) => value.trim()));
  if (!filled.length) return { lines: [], problem: "Ce fichier ne contient aucune ligne." };

  // Who is named head of family, group by group: a mark on the person's own line, or their name.
  const namedChefs = new Map<string, Set<string>>();
  for (const row of filled) {
    const mark = foldText(cell(row, "chef"));
    if (mark && !yes.includes(mark)) {
      const key = foldText(cell(row, "group"));
      namedChefs.set(key, (namedChefs.get(key) ?? new Set()).add(mark));
    }
  }

  const seen = new Set<string>();
  const lines = filled.map((row): ImportLine => {
    const group = cell(row, "group");
    const name = cell(row, "name");
    const id = cell(row, "id");
    const key = foldText(group);
    const existing = current.groups.find((g) => foldText(g.display_name) === key);
    const mark = foldText(cell(row, "chef"));
    const chef = yes.includes(mark) || !!namedChefs.get(key)?.has(foldText(name));
    const rawEmail = cell(row, "email").toLowerCase();
    const rawNumber = cell(row, "whatsapp");
    const whatsapp = importNumber(rawNumber);
    const language = foldText(cell(row, "language"));
    const slotsText = cell(row, "slots");
    const slots = Number(slotsText || 0);
    // Without an identifier, a guest of the same name in the same group is the one updated.
    const same = existing
      ? current.guests.find(
          (g) =>
            g.group_id === existing.id && !g.is_plus_one && foldText(g.name) === foldText(name),
        )
      : undefined;
    const lineKey = `${key}|${foldText(name)}`;
    let error = "";
    if (!group || !name) error = "Groupe et nom requis";
    else if (seen.has(lineKey)) error = "Doublon dans le fichier";
    else if (id && !current.guests.some((g) => g.id === id)) error = "Identifiant inconnu";
    else if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail))
      error = "Adresse e-mail invalide";
    else if (rawNumber && !whatsapp)
      error = "Numéro WhatsApp invalide : format international attendu (+33…)";
    else if (language && !languages[language]) error = "Langue inconnue : FR, EN ou AR";
    else if (!Number.isInteger(slots) || slots < 0 || slots > 10)
      error = "Places supplémentaires : un nombre de 0 à 10";
    seen.add(lineKey);
    return {
      id: id || same?.id || "",
      group,
      groupId: existing?.id ?? "",
      name,
      chef,
      chefId: "",
      email: rawEmail,
      whatsapp,
      locale:
        languages[language] ??
        (["fr", "en", "ar"] as const).find((l) => l === existing?.preferred_language) ??
        defaultLanguage,
      slots: Number.isInteger(slots) ? slots : 0,
      error,
    };
  });

  // Each group has one head of family, with an address and a number of their own.
  const chefMails = new Set<string>();
  for (const key of new Set(lines.map((line) => foldText(line.group)))) {
    const members = lines.filter((line) => foldText(line.group) === key);
    const first = members[0];
    if (!first || !key) continue;
    const chefs = members.filter((line) => line.chef);
    const access = current.recipients
      .filter((r) => r.group_id === first.groupId && !!first.groupId)
      .sort((a, b) => a.recipient_slot - b.recipient_slot);
    const holder = access.find((r) => !r.revoked_at) ?? access[0];
    const fail = (line: ImportLine, text: string) => {
      if (!line.error) line.error = text;
    };
    for (const written of namedChefs.get(key) ?? [])
      if (!members.some((line) => foldText(line.name) === written))
        fail(first, "Le chef de famille indiqué ne figure pas parmi les lignes du groupe");
    if (chefs.length > 1)
      for (const line of chefs) fail(line, "Un seul chef de famille par groupe");
    if (!chefs.length && !access.some((r) => !r.revoked_at))
      fail(first, "Aucun chef de famille indiqué pour ce groupe");
    const chef = chefs[0];
    if (chef && chefs.length === 1) {
      chef.chefId = holder?.id ?? "";
      const taken = current.recipients.some(
        (r) => r.sign_in_email.toLowerCase() === chef.email && r.id !== chef.chefId,
      );
      if (!chef.email || !chef.whatsapp)
        fail(chef, "Le chef de famille doit avoir un e-mail et un numéro WhatsApp");
      else if (taken || chefMails.has(chef.email))
        fail(chef, "Cette adresse est déjà celle d’un autre chef de famille");
      chefMails.add(chef.email);
    }
    // A new group takes the language of its head of family, and the largest number of places asked.
    if (!first.groupId) {
      const locale = chef?.locale ?? first.locale;
      const slots = Math.max(...members.map((line) => line.slots));
      for (const line of members) {
        line.locale = line.chef ? line.locale : locale;
        line.slots = slots;
      }
    }
  }
  return { lines, problem: "" };
}
