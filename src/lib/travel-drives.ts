// The drive from each lodging to the place of the reception, worked out from
// the addresses the administrators typed. Two public services of the
// OpenStreetMap world are asked, from the server and only when the page is
// saved: Nominatim finds where an address is, OSRM how long the drive takes.
// Neither needs a key. Both are shared and free, with rules this file keeps:
// Nominatim (https://operations.osmfoundation.org/policies/nominatim/) takes at
// most one request a second from the whole site, wants the site to say who it
// is, wants what it answered to be kept instead of asked again, and must be
// something the site's owner chose knowingly and can switch off: nothing is
// asked unless the administrators ticked `driveAuto`. The OSRM demo server
// (https://routing.openstreetmap.de/about.html) makes no promise and forbids
// heavy use, so every lodging goes in one request. A lodging whose minutes the
// couple typed is never looked up. Whatever fails leaves the drive empty: the
// page still saves.
import { driveDestination, driveKey, type Drives, type Travel } from "./site-pages";

/** At most one request a second to the geocoder, with a margin. */
export const geocodePause = 1100;
/** Addresses looked up in one call of the server; the rest waits for the next call. */
export const geocodeBatch = 8;
const answerDelay = 9000;

export type DriveTools = {
  fetch: (
    url: string,
    init: { headers: Record<string, string>; signal?: AbortSignal },
  ) => Promise<{
    ok: boolean;
    status: number;
    json: () => Promise<unknown>;
  }>;
  wait: (milliseconds: number) => Promise<void>;
  /** Who is asking, as the geocoder requires: the site's own address. */
  site: string;
};

export type DriveReport = {
  drives: Drives;
  /** Lodgings whose drive is now known. */
  done: number;
  /** Lodgings still to work out in a next call. */
  remaining: number;
  /** Addresses that were not found, as typed. */
  unknown: string[];
  /** Why the work stopped before the end, if it did. */
  problem: string;
};

const headers = (site: string) => ({
  Accept: "application/json",
  "User-Agent": `wedding-site (${site})`,
  Referer: site,
});

/** Where an address is: [latitude, longitude], or null when the geocoder knows no such place. */
export async function geocode(address: string, tools: DriveTools) {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(address)}`;
  const answer = await tools.fetch(url, {
    headers: headers(tools.site),
    signal: AbortSignal.timeout(answerDelay),
  });
  if (!answer.ok) throw new Error(`Recherche d’adresse : réponse ${answer.status}`);
  const found: unknown = await answer.json();
  const first: unknown = Array.isArray(found) ? found[0] : undefined;
  if (!first || typeof first !== "object") return null;
  const latitude = Number(Reflect.get(first, "lat"));
  const longitude = Number(Reflect.get(first, "lon"));
  return Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
    ? ([latitude, longitude] as [number, number])
    : null;
}

/** Minutes by car from each origin to the destination, in one request; null where no road joins them. */
export async function driveMinutes(
  origins: [number, number][],
  destination: [number, number],
  tools: DriveTools,
) {
  if (!origins.length) return [];
  // The service writes a point as longitude,latitude.
  const points = [destination, ...origins].map(([lat, lon]) => `${lon},${lat}`).join(";");
  const sources = origins.map((_, index) => index + 1).join(";");
  const url = `https://router.project-osrm.org/table/v1/driving/${points}?destinations=0&sources=${sources}`;
  const answer = await tools.fetch(url, {
    headers: headers(tools.site),
    signal: AbortSignal.timeout(answerDelay),
  });
  if (!answer.ok) throw new Error(`Calcul du trajet : réponse ${answer.status}`);
  const table: unknown = await answer.json();
  const rows: unknown =
    table && typeof table === "object" && Reflect.get(table, "code") === "Ok"
      ? Reflect.get(table, "durations")
      : undefined;
  if (!Array.isArray(rows)) throw new Error("Calcul du trajet : réponse inattendue");
  return origins.map((_, index) => {
    const row: unknown = rows[index];
    const seconds: unknown = Array.isArray(row) ? row[0] : undefined;
    return typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0
      ? Math.max(1, Math.round(seconds / 60))
      : null;
  });
}

/**
 * Works out the drives that are missing. A drive already known for the same
 * two addresses is kept and nothing is asked for it; an address already found
 * is not looked up again. An address that is not found, or two places no road
 * joins, give a drive of 0 for that pair of addresses, so they are not asked
 * about at every save. A service that does not answer stops the work: what was
 * found so far is kept, and the next call takes it from there.
 */
export async function fillDrives(
  travel: Pick<Travel, "places" | "stays" | "driveTo" | "driveAuto">,
  before: Drives,
  tools: DriveTools,
): Promise<DriveReport> {
  const destination = driveDestination(travel);
  // A lodging whose minutes were typed needs no lookup.
  const lodgings = travel.stays.filter((stay) => stay.address && !stay.driveMinutes);
  const drives: Drives = { stays: {}, geo: {} };
  const report: DriveReport = { drives, done: 0, remaining: 0, unknown: [], problem: "" };
  // Switched off: nothing is asked, and what was found earlier is left as it is.
  if (!travel.driveAuto) return { ...report, drives: before };
  if (!destination) return report;
  const keyOf = (address: string) => driveKey(address, destination.address);
  // Only what still stands for the addresses of today is kept.
  const addresses = new Set([destination.address, ...lodgings.map((stay) => stay.address)]);
  for (const [address, where] of Object.entries(before.geo))
    if (addresses.has(address)) drives.geo[address] = where;
  for (const stay of lodgings) {
    const known = before.stays[stay.id];
    if (known?.key === keyOf(stay.address)) drives.stays[stay.id] = known;
  }
  const missing = lodgings.filter((stay) => !drives.stays[stay.id]);
  if (!missing.length) return report;

  // Positions first, one address at a time and never faster than the geocoder allows.
  const wanted = [destination.address, ...missing.map((stay) => stay.address)].filter(
    (address, index, all) => !(address in drives.geo) && all.indexOf(address) === index,
  );
  let asked = 0;
  try {
    for (const address of wanted.slice(0, geocodeBatch)) {
      if (asked++) await tools.wait(geocodePause);
      drives.geo[address] = await geocode(address, tools);
    }
  } catch (error) {
    report.problem = error instanceof Error ? error.message : "Recherche d’adresse impossible";
  }

  const arrival = drives.geo[destination.address];
  if (arrival === null) report.unknown.push(destination.address);
  const located = missing.filter((stay) => stay.address in drives.geo);
  const ready: { id: string; address: string; from: [number, number] }[] = [];
  for (const stay of located) {
    const from = drives.geo[stay.address];
    if (arrival === undefined) continue;
    // Without one of the two positions there is no drive to give for these addresses.
    if (!from || !arrival) {
      drives.stays[stay.id] = { minutes: 0, key: keyOf(stay.address) };
      if (!from && !report.unknown.includes(stay.address)) report.unknown.push(stay.address);
    } else ready.push({ id: stay.id, address: stay.address, from });
  }
  if (ready.length && arrival && !report.problem) {
    try {
      const minutes = await driveMinutes(
        ready.map((stay) => stay.from),
        arrival,
        tools,
      );
      ready.forEach((stay, index) => {
        drives.stays[stay.id] = { minutes: minutes[index] ?? 0, key: keyOf(stay.address) };
        if (minutes[index]) report.done++;
      });
    } catch (error) {
      report.problem = error instanceof Error ? error.message : "Calcul du trajet impossible";
    }
  }
  report.remaining = missing.filter((stay) => !drives.stays[stay.id]).length;
  return report;
}
