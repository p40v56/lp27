// What the administrators' exports hold, as sheets of a workbook. Built from
// the data the administration already has in hand: nothing is fetched here.
import { guestText } from "./wedding-rules";
import { readSettings } from "./wedding-settings";
import { readProgramme } from "./programme";
import type { Cell, Sheet } from "./xlsx";
import type { ManagementData } from "./wedding.functions";

type Data = Pick<
  ManagementData,
  | "groups"
  | "guests"
  | "slots"
  | "events"
  | "eligibility"
  | "responses"
  | "seats"
  | "tables"
  | "groupMessages"
  | "songs"
  | "settings"
>;

/** Guests who count: named guests, plus additional places that were registered. */
function activeGuests(data: Data) {
  return data.guests.filter(
    (g) =>
      !g.is_plus_one || data.slots.some((s) => s.guest_id === g.id && s.state === "registered"),
  );
}

/** Group, name and table of a guest: the first columns of every list of people. */
function who(data: Data, guest: Data["guests"][number]) {
  const seat = data.seats.find((s) => s.guest_id === guest.id);
  return [
    data.groups.find((g) => g.id === guest.group_id)?.display_name ?? "",
    guest.name,
    data.tables.find((t) => t.id === seat?.table_id)?.name ?? "",
  ];
}

/** People in the order of their group, then of their name. */
function ordered(data: Data) {
  const group = (id: string) => data.groups.find((g) => g.id === id)?.display_name ?? "";
  return activeGuests(data).sort(
    (a, b) =>
      group(a.group_id).localeCompare(group(b.group_id), "fr") ||
      a.name.localeCompare(b.name, "fr"),
  );
}

/** The moments that ask for a reply today. */
const asked = (data: Data) => data.events.filter((e) => e.published);

/**
 * For the caterer: one line per person, with one column per dish holding 1
 * for the dish chosen and 0 otherwise (shown as "-"), so that a column adds up
 * to the number of plates. A person counts as present when coming to a moment
 * where a dish is served.
 */
export function catererSheet(data: Data): Sheet {
  const noDish = new Set(
    readProgramme(data.settings)
      .filter((m) => m.rsvp && !m.meal && m.eventId)
      .map((m) => m.eventId),
  );
  const served = asked(data).filter((e) => !noDish.has(e.id));
  // Without any moment marked with a dish, every moment asked counts.
  const meals = served.length ? served : asked(data);
  const people = ordered(data);
  const repliesOf = (guestId: string) => {
    const invited = data.eligibility.filter(
      (e) => e.guest_id === guestId && meals.some((v) => v.id === e.event_id),
    );
    const replies = invited.map((e) =>
      data.responses.find((r) => r.guest_id === guestId && r.event_id === e.event_id),
    );
    return { invited, coming: replies.filter((r) => r?.attending === true), replies };
  };
  // The dishes offered, then any dish chosen that is no longer in the list: nothing is lost.
  const dishes = [...readSettings(data.settings).mealOptions];
  for (const guest of people)
    for (const reply of repliesOf(guest.id).coming)
      if (reply?.meal && !dishes.includes(reply.meal)) dishes.push(reply.meal);
  const rows = people.map((guest): Cell[] => {
    const { invited, coming, replies } = repliesOf(guest.id);
    const presence = !invited.length
      ? "Non concerné"
      : coming.length
        ? "Présent"
        : replies.every((r) => r?.attending === false)
          ? "Absent"
          : "Sans réponse";
    const needs = [...new Set(coming.map((r) => r?.dietary?.trim() ?? "").filter(Boolean))];
    return [
      ...who(data, guest),
      data.groupMessages.find((m) => m.groupId === guest.group_id)?.text ?? "",
      presence,
      ...dishes.map((dish) => (coming.some((r) => r?.meal === dish) ? 1 : 0)),
      needs.join(" / "),
    ];
  });
  return {
    name: "Traiteur",
    headers: [
      "Groupe",
      "Nom",
      "Table",
      "Message du groupe",
      "Présence",
      ...dishes,
      "Besoins alimentaires",
    ],
    rows,
    dashZero: dishes.map((_, i) => 5 + i),
  };
}

/** Each person's reply, one column per moment that asks for one, named as guests see it. */
export function repliesSheet(data: Data): Sheet {
  const moments = asked(data);
  return {
    name: "Réponses invités",
    headers: ["Groupe", "Nom", "Table", ...moments.map((e) => guestText(e.name, "fr"))],
    rows: ordered(data).map((guest) => [
      ...who(data, guest),
      ...moments.map((event) => {
        if (!data.eligibility.some((e) => e.guest_id === guest.id && e.event_id === event.id))
          return "Non invité";
        const reply = data.responses.find(
          (r) => r.guest_id === guest.id && r.event_id === event.id,
        );
        return !reply || reply.attending === null
          ? "Sans réponse"
          : reply.attending
            ? "Oui"
            : "Non";
      }),
    ]),
  };
}

/** Songs promised, most promised first. */
export function songsSheet(data: Pick<Data, "songs">): Sheet {
  const tracks = new Map<string, { title: string; artist: string; url: string; count: number }>();
  for (const song of data.songs) {
    const key = song.track_id ?? `${song.title.toLowerCase()}|${song.artist.toLowerCase()}`;
    const known = tracks.get(key);
    tracks.set(key, {
      title: song.title,
      artist: song.artist,
      url: song.track_url ?? "",
      count: (known?.count ?? 0) + 1,
    });
  }
  return {
    name: "Chansons",
    headers: ["Titre", "Artiste", "Lien", "Promesses"],
    rows: [...tracks.values()]
      .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title, "fr"))
      .map((t) => [t.title, t.artist, t.url, t.count]),
  };
}

// Never part of an export: what opens an access, and addresses of private files that expire.
const secret = /token|^url$|Url$/;
const sheetTitles: Record<string, string> = {
  groups: "Groupes",
  guests: "Invités",
  recipients: "Chefs de famille",
  events: "Moments",
  eligibility: "Invitations aux moments",
  responses: "Réponses",
  songs: "Chansons",
  contacts: "Coordonnées",
  slots: "Places supplémentaires",
  sections: "Autres pages",
  tables: "Tables",
  seats: "Placement",
  photos: "Souvenirs",
  groupMessages: "Messages des groupes",
  sends: "Messages envoyés",
  deliveries: "Envois",
  audit: "Journal",
  settings: "Réglages",
};

const plainCell = (value: unknown): Cell =>
  value === null || value === undefined
    ? ""
    : typeof value === "string" || typeof value === "number" || typeof value === "boolean"
      ? value
      : JSON.stringify(value);

/** Everything the administration holds, one sheet per list, as a copy to keep. */
export function everythingSheets(data: Record<string, unknown>): Sheet[] {
  const sheets: Sheet[] = [];
  for (const [key, value] of Object.entries(data)) {
    const name = sheetTitles[key];
    if (!name) continue;
    if (Array.isArray(value)) {
      const rows = value.filter(
        (row): row is Record<string, unknown> => !!row && typeof row === "object",
      );
      const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))].filter(
        (header) => !secret.test(header),
      );
      sheets.push({
        name,
        headers,
        rows: rows.map((row) => headers.map((header) => plainCell(row[header]))),
      });
    } else if (value && typeof value === "object")
      sheets.push({
        name,
        headers: ["Réglage", "Valeur"],
        rows: Object.entries(value)
          .filter(([header]) => !secret.test(header))
          .map(([header, cell]) => [header, plainCell(cell)]),
      });
  }
  return sheets;
}
