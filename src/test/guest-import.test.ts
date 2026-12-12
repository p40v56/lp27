import { describe, expect, it } from "vitest";
import { importColumns, importNumber, readGuestImport } from "@/lib/guest-import";
import { xlsxFile } from "@/lib/xlsx";
import { columnIndex, readXlsx, sheetRows } from "@/lib/xlsx-read";

const head = [...importColumns];
const none = { groups: [], guests: [], recipients: [] };
const current = {
  groups: [{ id: "g1", display_name: "Famille Test", preferred_language: "en" }],
  guests: [
    { id: "a", group_id: "g1", name: "Ada Test" },
    { id: "b", group_id: "g1", name: "Bob Test" },
  ],
  recipients: [
    {
      id: "r1",
      group_id: "g1",
      name: "Ada Test",
      sign_in_email: "ada@example.com",
      recipient_slot: 1,
      revoked_at: null,
    },
  ],
};

describe("reading a workbook", () => {
  it("reads back what the site's own workbooks hold", async () => {
    const file = xlsxFile([
      {
        name: "Invités",
        headers: head,
        rows: [["Famille & Co", "x", "Zoé <1>", "FR", "", 33612345678]],
      },
    ]);
    const rows = await readXlsx(file);
    expect(rows[0]).toEqual(head);
    expect(rows[1]).toEqual(["Famille & Co", "x", "Zoé <1>", "FR", "", "33612345678"]);
  });

  it("puts each cell in its column, shared texts included", () => {
    const xml =
      `<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>` +
      `<row r="2"><c r="B2"><v>42</v></c><c r="D2" t="inlineStr"><is><t>a</t><t>&amp;b</t></is></c></row></sheetData>`;
    expect(sheetRows(xml, ["Groupe", "Nom"])).toEqual([
      ["Groupe", "", "Nom"],
      ["", "42", "", "a&b"],
    ]);
    expect(columnIndex("A1")).toBe(0);
    expect(columnIndex("AB7")).toBe(27);
  });

  it("refuses what is not a workbook", async () => {
    await expect(readXlsx(new TextEncoder().encode("Groupe;Nom"))).rejects.toThrow("classeur");
  });
});

describe("a number written in a spreadsheet", () => {
  it("is read with or without its +", () => {
    expect(importNumber("+33 6 12 34 56 78")).toBe("+33612345678");
    expect(importNumber("33612345678")).toBe("+33612345678");
    expect(importNumber("0033612345678")).toBe("+33612345678");
    expect(importNumber("06 12 34 56 78")).toBe("");
    expect(importNumber("")).toBe("");
  });
});

describe("the guest list as a file", () => {
  it("needs the columns Groupe and Nom", () => {
    expect(readGuestImport([["Famille X", "Zoé"]], none).problem).toContain("Groupe");
    expect(readGuestImport([head], none).problem).toContain("aucune ligne");
  });

  it("creates a group with its head of family and its guests", () => {
    const { lines, problem } = readGuestImport(
      [
        head,
        ["Famille Neuve", "", "Zoé Neuve", "", "", ""],
        ["Famille Neuve", "oui", "Yan Neuve", "AR", "Yan@Example.com", "+33612345678"],
      ],
      none,
    );
    expect(problem).toBe("");
    expect(lines.map((l) => l.error)).toEqual(["", ""]);
    expect(lines[1]).toMatchObject({
      chef: true,
      email: "yan@example.com",
      whatsapp: "+33612345678",
      locale: "ar",
      groupId: "",
      id: "",
    });
    // The group is created in the language of its head of family.
    expect(lines[0]?.locale).toBe("ar");
  });

  it("reads a head of family named on the lines of the group", () => {
    const { lines } = readGuestImport(
      [
        head,
        ["Famille Neuve", "Yan Neuve", "Zoé Neuve", "", "", ""],
        ["Famille Neuve", "Yan Neuve", "Yan Neuve", "FR", "yan@example.com", "+33612345678"],
      ],
      none,
    );
    expect(lines.map((l) => l.chef)).toEqual([false, true]);
    expect(lines.map((l) => l.error)).toEqual(["", ""]);
    const absent = readGuestImport([head, ["Famille Neuve", "Inconnu", "Zoé Neuve"]], none);
    expect(absent.lines[0]?.error).toContain("ne figure pas");
  });

  it("stops a group without a head of family", () => {
    const { lines } = readGuestImport(
      [head, ["Famille Neuve", "", "Zoé Neuve"], ["Famille Neuve", "", "Yan Neuve"]],
      none,
    );
    expect(lines[0]?.error).toBe("Aucun chef de famille indiqué pour ce groupe");
    expect(lines[1]?.error).toBe("");
  });

  it("wants the head of family's address and number, and one head only", () => {
    const incomplete = readGuestImport(
      [head, ["Famille Neuve", "x", "Yan Neuve", "", "yan@example.com", ""]],
      none,
    );
    expect(incomplete.lines[0]?.error).toContain("e-mail et un numéro WhatsApp");
    const two = readGuestImport(
      [
        head,
        ["Famille Neuve", "x", "Yan Neuve", "", "yan@example.com", "+33612345678"],
        ["Famille Neuve", "x", "Zoé Neuve", "", "zoe@example.com", "+33612345679"],
      ],
      none,
    );
    expect(two.lines.map((l) => l.error)).toEqual([
      "Un seul chef de famille par groupe",
      "Un seul chef de famille par groupe",
    ]);
  });

  it("refuses an address that already opens another group", () => {
    const { lines } = readGuestImport(
      [head, ["Famille Neuve", "x", "Yan Neuve", "", "ada@example.com", "+33612345678"]],
      current,
    );
    expect(lines[0]?.error).toContain("autre chef de famille");
  });

  it("updates the guests of a group that exists, which keeps its head of family", () => {
    const { lines } = readGuestImport(
      [
        head,
        ["famille test", "", "ADA TEST", "", "ada@example.com", "+33612345678"],
        ["Famille Test", "", "Cléo Test", "", "", ""],
      ],
      current,
    );
    expect(lines.map((l) => l.error)).toEqual(["", ""]);
    expect(lines[0]).toMatchObject({ id: "a", groupId: "g1", chef: false, locale: "en" });
    expect(lines[1]).toMatchObject({ id: "", groupId: "g1" });
  });

  it("hands the access of a group to the head of family the file names", () => {
    const { lines } = readGuestImport(
      [head, ["Famille Test", "x", "Bob Test", "", "bob@example.com", "+33612345678"]],
      current,
    );
    expect(lines[0]).toMatchObject({ error: "", chef: true, chefId: "r1", id: "b" });
  });

  it("names what is wrong on a line", () => {
    const { lines } = readGuestImport(
      [
        head,
        ["Famille Test", "", "Dan Test", "", "pas-une-adresse", ""],
        ["Famille Test", "", "Eve Test", "", "", "0612345678"],
        ["Famille Test", "", "Fay Test", "DE", "", ""],
        ["Famille Test", "", "Fay Test", "", "", ""],
        ["", "", "Gus Test", "", "", ""],
      ],
      current,
    );
    expect(lines.map((l) => l.error)).toEqual([
      "Adresse e-mail invalide",
      "Numéro WhatsApp invalide : format international attendu (+33…)",
      "Langue inconnue : FR, EN ou AR",
      "Doublon dans le fichier",
      "Groupe et nom requis",
    ]);
  });
});
