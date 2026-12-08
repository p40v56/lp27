import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  driveDestination,
  driveKey,
  driveText,
  drivesCredited,
  readDrives,
  readTravel,
  stayDrive,
  type Drives,
  type Place,
  type Stay,
} from "@/lib/site-pages";
import { fillDrives, geocodeBatch, geocodePause, type DriveTools } from "@/lib/travel-drives";
import { routeUrl } from "@/lib/wedding-rules";

const place = (id: string, address: string): Place => ({
  id,
  label: {},
  name: { fr: id },
  address,
  schedule: {},
  parking: {},
  notes: {},
  image: "",
});
const stay = (id: string, address: string): Stay => ({
  id,
  name: id,
  image: "",
  website: "",
  address,
  standing: "",
  price: "",
  rooms: "",
  notes: {},
  driveMinutes: 0,
});
const church = place("eglise", "1 place de l’Église, 00000 Ville");
const chateau = place("chateau", "2 allée du Château, 00000 Ville");
const hotel = stay("hotel", "3 rue du Parc, 00000 Ville");
const gite = stay("gite", "4 chemin du Moulin, 00000 Ville");
const none: Drives = { stays: {}, geo: {} };

/** The two services, answering from a list of known addresses; every request is recorded. */
function services(known: Record<string, [number, number]>, minutes: Record<string, number | null>) {
  const asked: { url: URL; headers: Record<string, string> }[] = [];
  const waits: number[] = [];
  const tools: DriveTools = {
    site: "https://site.example",
    wait: async (ms) => void waits.push(ms),
    fetch: async (address, init) => {
      const url = new URL(address);
      asked.push({ url, headers: init.headers });
      if (url.hostname === "nominatim.openstreetmap.org") {
        const found = known[url.searchParams.get("q") ?? ""];
        return {
          ok: true,
          status: 200,
          json: async () => (found ? [{ lat: String(found[0]), lon: String(found[1]) }] : []),
        };
      }
      // The table: the destination first, then every origin, written longitude,latitude.
      const points = url.pathname.split("/").pop()?.split(";") ?? [];
      const name = (point: string) =>
        Object.entries(known).find(([, [lat, lon]]) => `${lon},${lat}` === point)?.[0] ?? "";
      return {
        ok: true,
        status: 200,
        json: async () => ({
          code: "Ok",
          durations: points.slice(1).map((point) => {
            const value = minutes[name(point)];
            return [value === null || value === undefined ? null : value * 60];
          }),
        }),
      };
    },
  };
  return { tools, asked, waits };
}
const positions: Record<string, [number, number]> = {
  [chateau.address]: [48.5, 2.5],
  [hotel.address]: [48.6, 2.4],
  [gite.address]: [48.4, 2.6],
};
const travel = (stays: Stay[], driveTo = "") => ({
  places: [church, chateau],
  stays,
  driveTo,
  driveAuto: true,
});

describe("The place the drives lead to", () => {
  it("is the one chosen, else the last place with an address", () => {
    expect(driveDestination(travel([]))?.id).toBe("chateau");
    expect(driveDestination(travel([], "eglise"))?.id).toBe("eglise");
    // A place without an address cannot be driven to: the choice falls back.
    expect(driveDestination({ places: [church, place("salle", "")], driveTo: "salle" })?.id).toBe(
      "eglise",
    );
    expect(driveDestination({ places: [place("salle", "")], driveTo: "" })).toBeUndefined();
  });
});

describe("Working out the drives from the addresses", () => {
  it("finds each address once, a second apart, then asks for every drive in one request", async () => {
    const { tools, asked, waits } = services(positions, {
      [hotel.address]: 12.4,
      [gite.address]: 75,
    });
    const report = await fillDrives(travel([hotel, gite, stay("sans", "")]), none, tools);
    expect(report).toMatchObject({ done: 2, remaining: 0, unknown: [], problem: "" });
    expect(report.drives.stays).toEqual({
      hotel: { minutes: 12, key: driveKey(hotel.address, chateau.address) },
      gite: { minutes: 75, key: driveKey(gite.address, chateau.address) },
    });
    // Three addresses to find, then one table: four requests in all.
    expect(asked.map((request) => request.url.hostname)).toEqual([
      "nominatim.openstreetmap.org",
      "nominatim.openstreetmap.org",
      "nominatim.openstreetmap.org",
      "router.project-osrm.org",
    ]);
    // Never two address lookups within the same second.
    expect(waits).toEqual([geocodePause, geocodePause]);
    expect(geocodePause).toBeGreaterThanOrEqual(1000);
    // The site says who it is, as the geocoder asks.
    for (const request of asked) {
      expect(request.headers["User-Agent"]).toContain("https://site.example");
      expect(request.headers["Referer"]).toBe("https://site.example");
    }
    const table = asked[3]?.url;
    expect(table?.pathname).toBe("/table/v1/driving/2.5,48.5;2.4,48.6;2.6,48.4");
    expect(table?.searchParams.get("destinations")).toBe("0");
    expect(table?.searchParams.get("sources")).toBe("1;2");
  });

  it("asks nothing when every drive is known for the same two addresses", async () => {
    const { tools, asked } = services(positions, { [hotel.address]: 12 });
    const first = await fillDrives(travel([hotel]), none, tools);
    asked.length = 0;
    const again = await fillDrives(travel([hotel]), first.drives, tools);
    expect(asked).toEqual([]);
    expect(again.drives).toEqual(first.drives);
    expect(again).toMatchObject({ done: 0, remaining: 0 });
  });

  it("asks only about what changed, and keeps the positions it already has", async () => {
    const { tools, asked } = services(
      { ...positions, "5 rue Neuve, 00000 Ville": [48.7, 2.3] },
      { [hotel.address]: 12, [gite.address]: 20, "5 rue Neuve, 00000 Ville": 30 },
    );
    const first = await fillDrives(travel([hotel, gite]), none, tools);
    asked.length = 0;
    // The cottage moved: one address to find, one drive to ask for; the hotel is left alone.
    const moved = { ...gite, address: "5 rue Neuve, 00000 Ville" };
    const report = await fillDrives(travel([hotel, moved]), first.drives, tools);
    expect(asked.map((request) => request.url.hostname)).toEqual([
      "nominatim.openstreetmap.org",
      "router.project-osrm.org",
    ]);
    expect(asked[1]?.url.searchParams.get("sources")).toBe("1");
    expect(report.drives.stays["hotel"]).toEqual(first.drives.stays["hotel"]);
    expect(report.drives.stays["gite"]?.minutes).toBe(30);
    // The address that is no longer on the page is forgotten.
    expect(Object.keys(report.drives.geo).sort()).toEqual(
      [chateau.address, hotel.address, moved.address].sort(),
    );
    // Another destination: every drive is asked for again, without looking the lodgings up again.
    asked.length = 0;
    const turned = await fillDrives(
      { ...travel([hotel]), places: [church, chateau], driveTo: "eglise" },
      report.drives,
      services({ ...positions, [church.address]: [48.55, 2.45] }, { [hotel.address]: 8 }).tools,
    );
    expect(turned.drives.stays["hotel"]).toEqual({
      minutes: 8,
      key: driveKey(hotel.address, church.address),
    });
  });

  it("names an address that is not found, and does not ask about it at every save", async () => {
    const { tools, asked } = services(
      { [chateau.address]: [48.5, 2.5], [hotel.address]: [48.6, 2.4] },
      { [hotel.address]: null },
    );
    const report = await fillDrives(travel([hotel, gite]), none, tools);
    // The cottage's address is unknown; no road joins the hotel to the château.
    expect(report.unknown).toEqual([gite.address]);
    expect(report).toMatchObject({ done: 0, remaining: 0, problem: "" });
    expect(report.drives.stays["gite"]?.minutes).toBe(0);
    expect(report.drives.stays["hotel"]?.minutes).toBe(0);
    expect(report.drives.geo[gite.address]).toBeNull();
    asked.length = 0;
    await fillDrives(travel([hotel, gite]), report.drives, tools);
    expect(asked).toEqual([]);
    // Shown to nobody as a drive.
    expect(stayDrive(gite, chateau, report.drives)).toBe(0);
  });

  it("looks up a few addresses per call and says how many lodgings are left", async () => {
    const many = Array.from({ length: geocodeBatch + 3 }, (_, i) => stay(`s${i}`, `${i} rue A`));
    const known = Object.fromEntries([
      [chateau.address, [48.5, 2.5]],
      ...many.map((s, i) => [s.address, [48 + i / 100, 2 + i / 100]]),
    ]) as Record<string, [number, number]>;
    const minutes = Object.fromEntries(many.map((s) => [s.address, 10]));
    const { tools, asked } = services(known, minutes);
    const first = await fillDrives(travel(many), none, tools);
    const lookups = () =>
      asked.filter((request) => request.url.hostname.startsWith("nominatim")).length;
    expect(lookups()).toBe(geocodeBatch);
    // The destination took one lookup of the first call.
    expect(first).toMatchObject({ done: geocodeBatch - 1, remaining: 4, problem: "" });
    const second = await fillDrives(travel(many), first.drives, tools);
    expect(lookups()).toBe(many.length + 1);
    expect(second).toMatchObject({ done: 4, remaining: 0 });
    expect(Object.keys(second.drives.stays)).toHaveLength(many.length);
  });

  it("keeps what it found when a service does not answer, and takes it from there next time", async () => {
    const { tools } = services(positions, { [hotel.address]: 12, [gite.address]: 20 });
    let calls = 0;
    const flaky: DriveTools = {
      ...tools,
      fetch: async (url, init) => {
        // The second address lookup fails.
        if (++calls === 2) return { ok: false, status: 503, json: async () => ({}) };
        return tools.fetch(url, init);
      },
    };
    const report = await fillDrives(travel([hotel, gite]), none, flaky);
    expect(report.problem).toBe("Recherche d’adresse : réponse 503");
    expect(report).toMatchObject({ done: 0, remaining: 2 });
    expect(report.drives.geo).toEqual({ [chateau.address]: [48.5, 2.5] });
    const next = await fillDrives(travel([hotel, gite]), report.drives, tools);
    expect(next).toMatchObject({ done: 2, remaining: 0, problem: "" });
    // A table that is not one is a problem too, never a drive.
    const broken: DriveTools = {
      ...tools,
      fetch: async (url, init) =>
        url.includes("osrm")
          ? { ok: true, status: 200, json: async () => ({ code: "NoTable" }) }
          : tools.fetch(url, init),
    };
    const wrong = await fillDrives(travel([hotel]), none, broken);
    expect(wrong.problem).toBe("Calcul du trajet : réponse inattendue");
    expect(wrong.drives.stays).toEqual({});
  });

  it("does nothing without a place to drive to or a lodging with an address", async () => {
    const fetch = vi.fn();
    const tools: DriveTools = { site: "https://site.example", wait: async () => {}, fetch };
    expect(
      await fillDrives({ places: [], stays: [hotel], driveTo: "", driveAuto: true }, none, tools),
    ).toMatchObject({
      done: 0,
      remaining: 0,
    });
    expect(await fillDrives(travel([stay("sans", "")]), none, tools)).toMatchObject({ done: 0 });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("The couple's own choice and own minutes", () => {
  it("asks nothing of the services until the lookup was switched on, and keeps what was found", async () => {
    const fetch = vi.fn();
    const tools: DriveTools = { site: "https://site.example", wait: async () => {}, fetch };
    const before: Drives = {
      stays: { hotel: { minutes: 12, key: driveKey(hotel.address, chateau.address) } },
      geo: { [hotel.address]: [48.6, 2.4] },
    };
    const report = await fillDrives({ ...travel([hotel, gite]), driveAuto: false }, before, tools);
    expect(fetch).not.toHaveBeenCalled();
    expect(report).toMatchObject({ done: 0, remaining: 0, unknown: [], problem: "" });
    expect(report.drives).toEqual(before);
    // Nothing saved yet reads as switched off.
    expect(readTravel({}).driveAuto).toBe(false);
    expect(readTravel({ travel: { driveAuto: "yes" } }).driveAuto).toBe(false);
    expect(readTravel({ travel: { driveAuto: true } }).driveAuto).toBe(true);
  });

  it("never looks up a lodging whose minutes were typed, and shows those minutes first", async () => {
    const { tools, asked } = services(positions, { [gite.address]: 75 });
    const typed = { ...hotel, driveMinutes: 20 };
    const report = await fillDrives(travel([typed, gite]), none, tools);
    expect(report.drives.stays).toEqual({
      gite: { minutes: 75, key: driveKey(gite.address, chateau.address) },
    });
    expect(asked.filter((request) => request.url.searchParams.get("q") === hotel.address)).toEqual(
      [],
    );
    const drives: Drives = {
      stays: { hotel: { minutes: 12, key: driveKey(hotel.address, chateau.address) } },
      geo: {},
    };
    expect(stayDrive(typed, chateau, drives)).toBe(20);
    expect(stayDrive(typed, undefined, none)).toBe(20);
    expect(stayDrive(hotel, chateau, drives)).toBe(12);
    // The credit is due only when a shown drive comes from the services.
    expect(drivesCredited(travel([typed]), drives)).toBe(false);
    expect(drivesCredited(travel([hotel]), drives)).toBe(true);
    expect(drivesCredited(travel([hotel]), none)).toBe(false);
  });

  it("keeps typed minutes only when they are whole and within ten hours", () => {
    const saved = (driveMinutes: unknown) =>
      readTravel({ travel: { stays: [{ id: "hotel", name: "Hôtel", driveMinutes }] } }).stays[0]
        ?.driveMinutes;
    expect(saved(25)).toBe(25);
    expect(saved(600)).toBe(600);
    expect(saved(601)).toBe(0);
    expect(saved(-5)).toBe(0);
    expect(saved(12.5)).toBe(0);
    expect(saved("25")).toBe(0);
    expect(saved(undefined)).toBe(0);
  });
});

describe("What is kept and shown of the drives", () => {
  it("reads only drives and positions, and gives minutes only for the addresses they stand for", () => {
    const key = driveKey(hotel.address, chateau.address);
    const drives = readDrives({
      travel_drives: {
        stays: {
          hotel: { minutes: 12, key },
          gite: { minutes: -3, key },
          "bad id!": { minutes: 5, key },
          vide: { minutes: 5, key: "" },
        },
        geo: {
          [hotel.address]: [48.6, 2.4],
          [gite.address]: null,
          ailleurs: [120, 2],
          texte: "48,2",
        },
      },
    });
    expect(drives).toEqual({
      stays: { hotel: { minutes: 12, key } },
      geo: { [hotel.address]: [48.6, 2.4], [gite.address]: null },
    });
    expect(readDrives({})).toEqual(none);
    expect(stayDrive(hotel, chateau, drives)).toBe(12);
    // The lodging moved, or the drives lead elsewhere: the minutes no longer stand.
    expect(stayDrive({ ...hotel, address: "ailleurs" }, chateau, drives)).toBe(0);
    expect(stayDrive(hotel, church, drives)).toBe(0);
    expect(stayDrive(hotel, undefined, drives)).toBe(0);
  });

  it("writes minutes the way a guest reads them", () => {
    expect(driveText(12, "fr")).toBe("12 min");
    expect(driveText(60, "en")).toBe("1 h 00");
    expect(driveText(125, "ar-Latn")).toBe("2 h 05");
    expect(driveText(12, "ar")).toBe("12 دقيقة");
    expect(driveText(0, "fr")).toBe("");
  });

  it("opens the drive from one address to another", () => {
    const url = new URL(routeUrl(" 3 rue du Parc ", "2 allée du Château"));
    expect(url.searchParams.get("origin")).toBe("3 rue du Parc");
    expect(url.searchParams.get("destination")).toBe("2 allée du Château");
    expect(routeUrl("", "2 allée du Château")).toBe("");
    expect(routeUrl("3 rue du Parc", " ")).toBe("");
  });
});

describe("The programme's colours", () => {
  const css = readFileSync("src/styles.css", "utf8");
  const rule = (selector: string) =>
    new RegExp(`\\n${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`).exec(
      css,
    )?.[1] ?? "";

  it("draws the line and its dots in gold, and the links under a moment in the site's green", () => {
    expect(rule(".programme")).toContain("--programme-line: var(--stationery-gold)");
    expect(rule(".programme-line::after")).toContain("background: var(--programme-line)");
    expect(rule(".programme-text > :first-child::before")).toContain(
      "background: var(--programme-line)",
    );
    expect(rule(".programme-route")).toContain("color: var(--primary)");
    expect(css).not.toContain("--programme-ink");
  });

  it("puts the date on its own line under the title, in bold", () => {
    expect(rule(".programme-head")).not.toMatch(/display: flex/);
    expect(rule(".programme-head .programme-date")).toMatch(/font-weight: 700/);
  });
});
