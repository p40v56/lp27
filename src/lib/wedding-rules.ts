import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
export type GroupState = "complete" | "partial" | "outstanding";
export function groupState(
  eligible: { guest_id: string; event_id: string }[],
  responses: { guest_id: string; event_id: string; attending: boolean | null }[],
  slots: { state: string }[],
): GroupState {
  const answered =
    eligible.filter((e) =>
      responses.some(
        (r) => r.guest_id === e.guest_id && r.event_id === e.event_id && r.attending !== null,
      ),
    ).length + slots.filter((s) => s.state !== "unanswered").length;
  const total = eligible.length + slots.length;
  return total > 0 && answered === total ? "complete" : answered > 0 ? "partial" : "outstanding";
}
export function normalizeContact(channel: string, value: string, country: CountryCode = "FR") {
  if (channel === "email") {
    const email = value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Adresse e-mail invalide.");
    return email;
  }
  const phone = parsePhoneNumberFromString(value, country);
  if (!phone?.isValid()) throw new Error("Numéro international invalide.");
  return phone.number;
}
export function uniqueDestinations<T extends { channel: string; destination: string }>(
  rows: T[],
): T[] {
  return [
    ...new Map(
      rows.map((row) => [`${row.channel}:${row.destination.toLowerCase()}`, row]),
    ).values(),
  ];
}
export const photoLimit = 15 * 1024 * 1024;
export function allowedPhoto(type: string, size: number) {
  return ["image/jpeg", "image/png", "image/webp"].includes(type) && size > 0 && size <= photoLimit;
}
export function guestText(value: unknown, locale: string, fallback = "fr") {
  if (!value || typeof value !== "object") return "";
  const local = Reflect.get(value, locale);
  const defaultValue = Reflect.get(value, fallback);
  return typeof local === "string" && local
    ? local
    : typeof defaultValue === "string"
      ? defaultValue
      : "";
}
export function calendarFile(
  event: { id: string; starts_at: string | null; name: unknown; venue: unknown },
  locale: string,
) {
  if (!event.starts_at) return "";
  const date = (v: Date) =>
    v
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
  const escape = (v: string) =>
    v.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Invitation privee//Wedding//FR",
    "BEGIN:VEVENT",
    `UID:${event.id}@wedding`,
    `DTSTAMP:${date(new Date())}`,
    `DTSTART:${date(new Date(event.starts_at))}`,
    `SUMMARY:${escape(guestText(event.name, locale))}`,
    `LOCATION:${escape(guestText(event.venue, locale))}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
export function downloadText(name: string, text: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * What a group still has to answer: each invited guest and event without a
 * reply, plus the number of additional places neither registered nor declined.
 */
export function missingReplies(
  eligible: { guest_id: string; event_id: string }[],
  responses: { guest_id: string; event_id: string; attending: boolean | null }[],
  slots: { state: string }[],
) {
  const unanswered = eligible.filter(
    (e) =>
      !responses.some(
        (r) => r.guest_id === e.guest_id && r.event_id === e.event_id && r.attending !== null,
      ),
  );
  return { unanswered, openSlots: slots.filter((s) => s.state === "unanswered").length };
}

/**
 * The headline figures, counted in people rather than groups. Everyone invited
 * counts: each named guest, and each additional place granted to a group
 * whether or not a name was given for it. A person has replied once they
 * answered a moment that asks for a reply, or once their additional place was
 * declined. With several moments asked, someone coming to at least one is
 * confirmed; someone who said no to all those they answered is declining.
 */
export function replyStats(input: {
  guests: { id: string; is_plus_one: boolean }[];
  slots: { state: string; guest_id: string | null }[];
  responses: { guest_id: string; event_id: string; attending: boolean | null }[];
  events: { id: string; published: boolean }[];
}) {
  const asked = new Set(input.events.filter((e) => e.published).map((e) => e.id));
  const answerOf = (guestId: string) => {
    const answers = input.responses.filter(
      (r) => r.guest_id === guestId && asked.has(r.event_id) && r.attending !== null,
    );
    if (!answers.length) return "pending";
    return answers.some((r) => r.attending) ? "confirmed" : "declined";
  };
  const people = [
    ...input.guests.filter((g) => !g.is_plus_one).map((g) => answerOf(g.id)),
    ...input.slots.map((slot) =>
      slot.state === "declined"
        ? "declined"
        : slot.state === "registered" && slot.guest_id
          ? answerOf(slot.guest_id)
          : "pending",
    ),
  ];
  const confirmed = people.filter((p) => p === "confirmed").length;
  const declined = people.filter((p) => p === "declined").length;
  return {
    invited: people.length,
    received: confirmed + declined,
    pending: people.length - confirmed - declined,
    confirmed,
    declined,
    asked: asked.size,
  };
}

/**
 * Whether the song promise ("And I promise to dance if you play this song…") is
 * offered to a guest: they come to the dancing, or, when no moment is marked as
 * the dancing, they come to anything at all.
 */
export function promisesSong(attendingEventIds: string[], songEvents: string[]) {
  if (!attendingEventIds.length) return false;
  return !songEvents.length || attendingEventIds.some((id) => songEvents.includes(id));
}

/** Keeps a table, with the places around it, inside the edges of the plan. */
export function insidePlan(x: number, y: number) {
  return {
    x: Math.min(91, Math.max(9, Math.round(x))),
    y: Math.min(86, Math.max(14, Math.round(y))),
  };
}

/** Where a table stands on the plan, in hundredths of its width and height, to a tenth. Its centre stays on the plan. */
export function planSpot(x: number, y: number) {
  const fit = (value: number) =>
    Math.min(98.5, Math.max(1.5, Math.round((Number.isFinite(value) ? value : 50) * 10) / 10));
  return { x: fit(x), y: fit(y) };
}

/** The picture of the venue behind the tables, kept in the private storage. */
export const isSeatingFile = (value: string) => /^seating\/[0-9a-f-]{36}$/.test(value);
/** Tables can be drawn from less than half to twice their usual size, all by the same amount. */
export const tableScaleRange = [0.4, 2] as const;
/** Width over height of the plan: a venue picture between a tall strip and a wide one. */
export const planRatioRange = [0.4, 3] as const;

export type SeatingPlan = {
  /** Empty, or the path of the imported picture of the venue. */
  image: string;
  /** Width over height of that picture; 0 without one. */
  ratio: number;
  /** How large every table is drawn: 1 is the usual size. */
  tableScale: number;
  /** A table's exact spot once it was moved by hand, by table. */
  spots: Record<string, { x: number; y: number }>;
};

/** Reads the saved plan of the venue; anything unreadable falls back to a plain plan and usual sizes. */
export function readSeatingPlan(values: unknown): SeatingPlan {
  const saved: unknown =
    values && typeof values === "object" && !Array.isArray(values)
      ? Reflect.get(values, "seating_plan")
      : undefined;
  const plan: SeatingPlan = { image: "", ratio: 0, tableScale: 1, spots: {} };
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return plan;
  const image: unknown = Reflect.get(saved, "image");
  const ratio: unknown = Reflect.get(saved, "ratio");
  if (
    typeof image === "string" &&
    isSeatingFile(image) &&
    typeof ratio === "number" &&
    ratio >= planRatioRange[0] &&
    ratio <= planRatioRange[1]
  ) {
    plan.image = image;
    plan.ratio = ratio;
  }
  const scale: unknown = Reflect.get(saved, "tableScale");
  if (typeof scale === "number" && Number.isFinite(scale))
    plan.tableScale = Math.min(tableScaleRange[1], Math.max(tableScaleRange[0], scale));
  const spots: unknown = Reflect.get(saved, "spots");
  if (spots && typeof spots === "object" && !Array.isArray(spots))
    for (const [id, spot] of Object.entries(spots)) {
      if (!spot || typeof spot !== "object") continue;
      const x: unknown = Reflect.get(spot, "x");
      const y: unknown = Reflect.get(spot, "y");
      if (
        typeof x === "number" &&
        typeof y === "number" &&
        Number.isFinite(x) &&
        Number.isFinite(y)
      )
        plan.spots[id] = planSpot(x, y);
    }
  return plan;
}

/** The place chosen for each guest at their table, by guest: 0 is the place at the top. */
export function readSeatPositions(values: unknown): Record<string, number> {
  const saved: unknown =
    values && typeof values === "object" && !Array.isArray(values)
      ? Reflect.get(values, "seat_positions")
      : undefined;
  const result: Record<string, number> = {};
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return result;
  for (const [guestId, place] of Object.entries(saved))
    if (typeof place === "number" && Number.isInteger(place) && place >= 0 && place < 40)
      result[guestId] = place;
  return result;
}

/**
 * Who sits on each place around a table. A guest with a chosen place gets it;
 * the others take the free places in turn, so every seated guest shows on the
 * plan even before places were chosen one by one.
 */
export function seatLayout<T extends { guest_id: string; guest_name: string }>(
  capacity: number,
  seated: T[],
  positions: Record<string, number>,
): (T | null)[] {
  const places: (T | null)[] = Array.from({ length: Math.max(0, capacity) }, () => null);
  const waiting: T[] = [];
  const ordered = [...seated].sort(
    (a, b) => a.guest_name.localeCompare(b.guest_name) || a.guest_id.localeCompare(b.guest_id),
  );
  for (const seat of ordered) {
    const place = positions[seat.guest_id];
    if (place !== undefined && place < places.length && !places[place]) places[place] = seat;
    else waiting.push(seat);
  }
  for (const seat of waiting) {
    const free = places.indexOf(null);
    if (free === -1) break;
    places[free] = seat;
  }
  return places;
}

/** A free spot for a new table, away from the tables already on the plan. */
export function freeTableSpot(tables: { x: number; y: number }[]) {
  for (let y = 20; y <= 80; y += 20)
    for (let x = 14; x <= 86; x += 18)
      if (!tables.some((t) => Math.abs(t.x - x) < 14 && Math.abs(t.y - y) < 16)) return { x, y };
  return { x: 50, y: 50 };
}

/**
 * Places tables on the floor plan. A position chosen by the administrators is
 * kept. Tables that still share one exact spot were never positioned: those are
 * spread on an even grid so they stay apart until someone places them.
 */
export function tablePositions<T extends { id: string; x: number; y: number }>(tables: T[]) {
  const spot = (t: { x: number; y: number }) => `${t.x}:${t.y}`;
  const counts = new Map<string, number>();
  for (const t of tables) counts.set(spot(t), (counts.get(spot(t)) ?? 0) + 1);
  const unplaced = tables.filter((t) => (counts.get(spot(t)) ?? 0) > 1);
  const columns = Math.max(1, Math.ceil(Math.sqrt(unplaced.length)));
  const rows = Math.max(1, Math.ceil(unplaced.length / columns));
  return tables.map((t) => {
    const index = unplaced.indexOf(t);
    if (index === -1) {
      return { id: t.id, ...insidePlan(t.x, t.y) };
    }
    return {
      id: t.id,
      ...insidePlan(
        ((index % columns) + 0.5) * (100 / columns),
        (Math.floor(index / columns) + 0.5) * (100 / rows),
      ),
    };
  });
}

/** A link that opens the guest's own maps app on the venue. */
export function mapsUrl(venue: string) {
  return venue.trim()
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(venue.trim())}`
    : "";
}

/** A link that opens the drive from one address to another. */
export function routeUrl(from: string, to: string) {
  return from.trim() && to.trim()
    ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(from.trim())}&destination=${encodeURIComponent(to.trim())}&travelmode=driving`
    : "";
}
