import { describe, expect, it } from "vitest";
import { cellName, crc32, xlsxFile, type Sheet } from "@/lib/xlsx";
import { catererSheet, everythingSheets, repliesSheet, songsSheet } from "@/lib/exports";

const church = "30000000-0000-4000-8000-000000000001";
const dinner = "30000000-0000-4000-8000-000000000002";
const party = "30000000-0000-4000-8000-000000000003";
const old = "30000000-0000-4000-8000-000000000009";
const person = (id: string, group_id: string, name: string, is_plus_one = false) => ({
  id,
  group_id,
  name,
  is_plus_one,
});
const reply = (
  guest_id: string,
  event_id: string,
  attending: boolean | null,
  meal = "",
  dietary = "",
) => ({
  id: `${guest_id}-${event_id}`,
  guest_id,
  event_id,
  attending,
  meal,
  dietary,
});
const data = {
  settings: {
    meal_options: ["Bœuf", "Poisson", "Végétarien", "Enfant"],
    programme: [
      { id: "ceremonie", title: { fr: "Un grand OUI" }, rsvp: true, meal: false, eventId: church },
      { id: "diner", title: { fr: "Repas assis" }, rsvp: true, meal: true, eventId: dinner },
      { id: "soiree", title: { fr: "Soirée dansante" }, rsvp: true, meal: false, eventId: party },
    ],
  },
  groups: [
    { id: "g2", display_name: "Zoé et Sam" },
    { id: "g1", display_name: "Famille Exemple" },
  ],
  guests: [
    person("p4", "g2", "Sam Autre"),
    person("p3", "g2", "Zoé Autre"),
    person("p2", "g1", "Camille Exemple"),
    person("p1", "g1", "Alex Exemple"),
    person("p5", "g2", "Invité en plus", true),
    person("p6", "g2", "Place refusée", true),
  ],
  slots: [
    { group_id: "g2", guest_id: "p5", state: "registered" },
    { group_id: "g2", guest_id: "p6", state: "declined" },
  ],
  events: [
    { id: church, name: { fr: "Église" }, published: true },
    { id: dinner, name: { fr: "Repas" }, published: true },
    { id: party, name: { fr: "Soirée" }, published: true },
    { id: old, name: { fr: "Ancien moment" }, published: false },
  ],
  eligibility: [
    ...["p1", "p2", "p3", "p5"].flatMap((guest_id) =>
      [church, dinner, party, old].map((event_id) => ({ guest_id, event_id })),
    ),
    // Sam is invited to the party only.
    { guest_id: "p4", event_id: party },
  ],
  responses: [
    reply("p1", church, true),
    reply("p1", dinner, true, "Poisson"),
    reply("p1", party, false),
    reply("p2", dinner, true, "Bœuf", " Sans gluten "),
    reply("p2", church, false, "Bœuf", "Ignoré : pas de plat à l’église"),
    reply("p3", dinner, false, "Bœuf"),
    reply("p5", dinner, true, "Homard", "Allergie aux noix"),
    reply("p1", old, true, "Enfant"),
  ],
  seats: [{ guest_id: "p2", table_id: "t1" }],
  tables: [{ id: "t1", name: "Cèdre" }],
  groupMessages: [{ groupId: "g1", text: "Hâte d’y être !" }],
  songs: [
    {
      title: "Dancing Queen",
      artist: "ABBA",
      track_id: "a",
      track_url: "https://open.spotify.com/track/a",
    },
    { title: "Ya Lili", artist: "Balti", track_id: null, track_url: null },
    {
      title: "Dancing Queen",
      artist: "ABBA",
      track_id: "a",
      track_url: "https://open.spotify.com/track/a",
    },
  ],
} as unknown as Parameters<typeof catererSheet>[0];

describe("The caterer's export", () => {
  const sheet = catererSheet(data);

  it("has one column per dish offered, then any other dish chosen", () => {
    expect(sheet.headers).toEqual([
      "Groupe",
      "Nom",
      "Table",
      "Message du groupe",
      "Présence",
      "Bœuf",
      "Poisson",
      "Végétarien",
      "Enfant",
      "Homard",
      "Besoins alimentaires",
    ]);
    // The dish columns, and only they, show "-" for 0.
    expect(sheet.dashZero).toEqual([5, 6, 7, 8, 9]);
  });

  it("has one line per person, by group then by name, with 1 under the dish chosen", () => {
    expect(sheet.rows).toEqual([
      ["Famille Exemple", "Alex Exemple", "", "Hâte d’y être !", "Présent", 0, 1, 0, 0, 0, ""],
      // The dish and the needs come from the meal, never from a moment without a dish.
      [
        "Famille Exemple",
        "Camille Exemple",
        "Cèdre",
        "Hâte d’y être !",
        "Présent",
        1,
        0,
        0,
        0,
        0,
        "Sans gluten",
      ],
      // A registered additional place counts; a declined one is not listed.
      ["Zoé et Sam", "Invité en plus", "", "", "Présent", 0, 0, 0, 0, 1, "Allergie aux noix"],
      // Not invited to the meal at all.
      ["Zoé et Sam", "Sam Autre", "", "", "Non concerné", 0, 0, 0, 0, 0, ""],
      // Said no to the meal: no dish counted, even though one was once chosen.
      ["Zoé et Sam", "Zoé Autre", "", "", "Absent", 0, 0, 0, 0, 0, ""],
    ]);
    // Each dish column adds up to the plates to prepare.
    const plates = [5, 6, 7, 8, 9].map((c) =>
      sheet.rows.reduce((sum, row) => sum + Number(row[c]), 0),
    );
    expect(plates).toEqual([1, 1, 0, 0, 1]);
  });

  it("waits for a reply before saying absent", () => {
    const waiting = catererSheet({ ...data, responses: [] });
    expect(waiting.rows.map((row) => row[4])).toEqual([
      "Sans réponse",
      "Sans réponse",
      "Sans réponse",
      "Non concerné",
      "Sans réponse",
    ]);
  });
});

describe("The guests' replies export", () => {
  it("has one column per moment that asks for a reply, named as guests see it", () => {
    const sheet = repliesSheet(data);
    expect(sheet.headers).toEqual(["Groupe", "Nom", "Table", "Église", "Repas", "Soirée"]);
    expect(sheet.rows).toEqual([
      ["Famille Exemple", "Alex Exemple", "", "Oui", "Oui", "Non"],
      ["Famille Exemple", "Camille Exemple", "Cèdre", "Non", "Oui", "Sans réponse"],
      ["Zoé et Sam", "Invité en plus", "", "Sans réponse", "Oui", "Sans réponse"],
      ["Zoé et Sam", "Sam Autre", "", "Non invité", "Non invité", "Sans réponse"],
      ["Zoé et Sam", "Zoé Autre", "", "Sans réponse", "Non", "Sans réponse"],
    ]);
  });
});

describe("The other exports", () => {
  it("counts promises per song, most promised first", () => {
    expect(songsSheet(data).rows).toEqual([
      ["Dancing Queen", "ABBA", "https://open.spotify.com/track/a", 2],
      ["Ya Lili", "Balti", "", 1],
    ]);
  });

  it("gives one sheet per list, without anything that opens an access", () => {
    const sheets = everythingSheets({
      recipients: [
        { id: "r1", name: "Camille", sign_in_email: "c@example.com", token_hash: "secret" },
      ],
      photos: [{ id: "ph1", caption: "Bravo", url: "https://signed.example/x" }],
      songs: [{ title: "A", track_url: "https://open.spotify.com/track/a", extra: { a: 1 } }],
      settings: { couple_names: "A & B", meal_options: ["Bœuf"] },
      postcardUrl: "https://signed.example/card",
      programmeImages: { a: "https://signed.example/a" },
      sendingStatus: { job: true },
    });
    expect(sheets.map((sheet) => sheet.name)).toEqual([
      "Chefs de famille",
      "Souvenirs",
      "Chansons",
      "Réglages",
    ]);
    expect(sheets[0]?.headers).toEqual(["id", "name", "sign_in_email"]);
    expect(sheets[1]?.headers).toEqual(["id", "caption"]);
    // A public link of a song stays; a value that is not a plain one is written out.
    expect(sheets[2]?.rows).toEqual([["A", "https://open.spotify.com/track/a", '{"a":1}']]);
    expect(sheets[3]?.rows).toEqual([
      ["couple_names", "A & B"],
      ["meal_options", '["Bœuf"]'],
    ]);
    expect(JSON.stringify(sheets)).not.toContain("signed.example");
    expect(JSON.stringify(sheets)).not.toContain("secret");
  });
});

/** Reads back a zip written without compression: the name and the text of each file in it. */
function unzip(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = new TextDecoder();
  const files = new Map<string, string>();
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = text.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    expect(view.getUint32(local, true)).toBe(0x04034b50);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const content = bytes.subarray(start, start + size);
    // The check value written for the file is the one of its content.
    expect(view.getUint32(at + 16, true)).toBe(crc32(content));
    files.set(name, text.decode(content));
    at += 46 + nameLength;
  }
  return files;
}

describe("An Excel workbook written by the site", () => {
  const sheet: Sheet = {
    name: "Traiteur / 2027 : [essai]",
    headers: ["Nom", "Bœuf", "Note"],
    rows: [
      ["=SUM(A1:A9)", 1, 'a < b & "c"\nligne 2'],
      ["Zoé", 0, null],
    ],
    dashZero: [1],
  };
  const files = unzip(xlsxFile([sheet, { ...sheet, rows: [] }]));

  it("names cells the way spreadsheets do", () => {
    expect([
      cellName(0, 0),
      cellName(25, 0),
      cellName(26, 1),
      cellName(701, 9),
      cellName(702, 0),
    ]).toEqual(["A1", "Z1", "AA2", "ZZ10", "AAA1"]);
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("holds the parts a workbook needs, one sheet file per sheet", () => {
    expect([...files.keys()]).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/workbook.xml",
      "xl/_rels/workbook.xml.rels",
      "xl/styles.xml",
      "xl/worksheets/sheet1.xml",
      "xl/worksheets/sheet2.xml",
    ]);
    // Characters a sheet name cannot hold are replaced, and a name is never used twice.
    expect(files.get("xl/workbook.xml")).toContain('name="Traiteur   2027    essai"');
    expect(files.get("xl/workbook.xml")).toContain('name="Traiteur   2027    essai 2"');
  });

  it("writes every text as text, so that nothing in a cell can run as a formula", () => {
    const xml = files.get("xl/worksheets/sheet1.xml") ?? "";
    expect(xml).toContain(
      '<c r="A2" t="inlineStr" s="0"><is><t xml:space="preserve">=SUM(A1:A9)</t></is></c>',
    );
    expect(xml).not.toContain("<f>");
    expect(xml).toContain("a &lt; b &amp; &quot;c&quot;\nligne 2");
  });

  it("leaves out what XML cannot hold and keeps everything else, emoji included", () => {
    const odd = xlsxFile([
      {
        name: "A",
        headers: ["x"],
        rows: [["a\u0000b\u0008c\uFFFEd \uD83C\uDF89 e\uD83Cf\uDF89g\ttab"]],
      },
    ]);
    expect(unzip(odd).get("xl/worksheets/sheet1.xml")).toContain(">abcd \uD83C\uDF89 efg\ttab<");
  });

  it("writes numbers as numbers, with a dash for zero in the columns asked", () => {
    const xml = files.get("xl/worksheets/sheet1.xml") ?? "";
    expect(xml).toContain('<c r="B2" s="2"><v>1</v></c>');
    expect(xml).toContain('<c r="B3" s="2"><v>0</v></c>');
    expect(files.get("xl/styles.xml")).toContain('formatCode="0;-0;&quot;-&quot;"');
    // An empty cell is left out, the first line is bold and stays in view, every column can be filtered.
    expect(xml).not.toContain('r="C3"');
    expect(xml).toContain('<c r="A1" t="inlineStr" s="1">');
    expect(xml).toContain('state="frozen"');
    expect(xml).toContain('<autoFilter ref="A1:C3"/>');
  });
});
