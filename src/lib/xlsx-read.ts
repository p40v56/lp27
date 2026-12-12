// Reads the first sheet of an Excel workbook (.xlsx) in the browser, without a
// library: a workbook is a zip archive of XML files. Only what an import needs
// is read: the text of each cell, line by line.

const u16 = (bytes: Uint8Array, at: number) => (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8);
const u32 = (bytes: Uint8Array, at: number) => (u16(bytes, at) | (u16(bytes, at + 2) << 16)) >>> 0;

type Entry = { path: string; method: number; size: number; packed: number; offset: number };

/** The files of a zip archive, from the list written at its end. */
function entries(bytes: Uint8Array): Entry[] {
  let end = -1;
  for (let at = bytes.length - 22; at >= 0 && at >= bytes.length - 22 - 0xffff; at--)
    if (u32(bytes, at) === 0x06054b50) {
      end = at;
      break;
    }
  if (end < 0) throw new Error("Ce fichier n’est pas un classeur Excel (.xlsx).");
  const count = u16(bytes, end + 10);
  let at = u32(bytes, end + 16);
  const decoder = new TextDecoder();
  const found: Entry[] = [];
  for (let i = 0; i < count && u32(bytes, at) === 0x02014b50; i++) {
    const nameLength = u16(bytes, at + 28);
    found.push({
      path: decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength)),
      method: u16(bytes, at + 10),
      packed: u32(bytes, at + 20),
      size: u32(bytes, at + 24),
      offset: u32(bytes, at + 42),
    });
    at += 46 + nameLength + u16(bytes, at + 30) + u16(bytes, at + 32);
  }
  return found;
}

async function inflate(packed: Uint8Array) {
  const stream = new DecompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  // Written and read at the same time: the reading below is what lets the writing go on.
  const written = writer.write(packed as BufferSource).then(() => writer.close());
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value as Uint8Array);
    length += (value as Uint8Array).length;
  }
  await written;
  const out = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/** The text of one file of the archive; empty when it is not there. */
async function fileText(bytes: Uint8Array, list: Entry[], path: string) {
  const entry = list.find((e) => e.path === path);
  if (!entry) return "";
  const start = entry.offset + 30 + u16(bytes, entry.offset + 26) + u16(bytes, entry.offset + 28);
  const packed = bytes.subarray(start, start + entry.packed);
  if (entry.method === 0) return new TextDecoder().decode(packed);
  if (entry.method !== 8) throw new Error("Ce classeur Excel ne peut pas être lu.");
  // A workbook far larger than a guest list is not read.
  if (entry.size > 20 * 1024 * 1024) throw new Error("Ce classeur Excel est trop volumineux.");
  return new TextDecoder().decode(await inflate(packed));
}

const unescapeXml = (value: string) =>
  value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&");

/** The text of an element that holds one or several <t> (a text written in several styles). */
const texts = (xml: string) =>
  [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescapeXml(m[1] ?? "")).join("");

/** The column a cell stands in, from its name: "A1" is 0, "AB7" is 27. */
export function columnIndex(cell: string) {
  let index = 0;
  for (const letter of cell.toUpperCase().match(/^[A-Z]+/)?.[0] ?? "")
    index = index * 26 + letter.charCodeAt(0) - 64;
  return index - 1;
}

/** The cells of a sheet, line by line, as text; an empty cell is an empty text. */
export function sheetRows(sheetXml: string, shared: string[]) {
  const rows: string[][] = [];
  for (const row of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    let next = 0;
    for (const cell of (row[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attributes = cell[1] ?? "";
      const inner = cell[2] ?? "";
      const name = /\br="([A-Za-z]+\d+)"/.exec(attributes)?.[1];
      const column = name ? columnIndex(name) : next;
      const type = /\bt="([^"]+)"/.exec(attributes)?.[1] ?? "";
      const value = unescapeXml(/<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? "");
      const text =
        type === "s"
          ? (shared[Number(value)] ?? "")
          : type === "inlineStr"
            ? texts(inner)
            : type === "b"
              ? value === "1"
                ? "TRUE"
                : "FALSE"
              : value;
      while (cells.length < column) cells.push("");
      cells[column] = text.trim();
      next = column + 1;
    }
    rows.push(cells);
  }
  return rows;
}

/** The lines of the first sheet of a workbook. */
export async function readXlsx(file: ArrayBuffer | Uint8Array) {
  const bytes = file instanceof Uint8Array ? file : new Uint8Array(file);
  const list = entries(bytes);
  const sheets = list
    .map((e) => /^xl\/worksheets\/sheet(\d+)\.xml$/.exec(e.path))
    .filter((m): m is RegExpExecArray => !!m)
    .sort((a, b) => Number(a[1]) - Number(b[1]));
  const first = sheets[0]?.[0];
  if (!first) throw new Error("Ce fichier n’est pas un classeur Excel (.xlsx).");
  const sharedXml = await fileText(bytes, list, "xl/sharedStrings.xml");
  const shared = [...sharedXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) =>
    texts(m[1] ?? ""),
  );
  return sheetRows(await fileText(bytes, list, first), shared);
}
