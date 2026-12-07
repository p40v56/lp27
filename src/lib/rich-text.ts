// Formatted text for the wedding programme: bold, italic, underline and line
// breaks only. It is stored as plain text with <b>, <i>, <u> marks and never
// inserted into a page as HTML: it is read into runs, and the page builds its
// own elements from them. Anything else typed with angle brackets stays text.

export type RichRun = {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
};

const mark = /<(\/?)([biu])>/g;

function decode(text: string) {
  return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function encode(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Reads stored text into runs of one style each. Line breaks stay inside the text. */
export function parseRich(value: string): RichRun[] {
  const runs: RichRun[] = [];
  const depth = { b: 0, i: 0, u: 0 };
  const push = (raw: string) => {
    const text = decode(raw);
    if (!text) return;
    const style = { bold: depth.b > 0, italic: depth.i > 0, underline: depth.u > 0 };
    const last = runs[runs.length - 1];
    if (
      last &&
      last.bold === style.bold &&
      last.italic === style.italic &&
      last.underline === style.underline
    )
      last.text += text;
    else runs.push({ text, ...style });
  };
  let from = 0;
  for (const match of value.matchAll(mark)) {
    push(value.slice(from, match.index));
    from = match.index + match[0].length;
    const key = match[2] as "b" | "i" | "u";
    depth[key] = Math.max(0, depth[key] + (match[1] ? -1 : 1));
  }
  push(value.slice(from));
  return runs;
}

/** Writes runs back to the stored form. */
export function writeRich(runs: RichRun[]) {
  return runs
    .map((run) => {
      const open = `${run.bold ? "<b>" : ""}${run.italic ? "<i>" : ""}${run.underline ? "<u>" : ""}`;
      const close = `${run.underline ? "</u>" : ""}${run.italic ? "</i>" : ""}${run.bold ? "</b>" : ""}`;
      return run.text ? `${open}${encode(run.text)}${close}` : "";
    })
    .join("");
}

/** The words alone, on one line: for labels, lists and calendar entries. */
export function plainText(value: string) {
  return parseRich(value)
    .map((run) => run.text)
    .join("")
    .replace(/\s*\n\s*/g, " ")
    .trim();
}

type Style = Pick<RichRun, "bold" | "italic" | "underline">;
const blocks = new Set(["DIV", "P", "LI", "H1", "H2", "H3", "H4", "BLOCKQUOTE"]);

/**
 * Reads what was typed in the editing box back into the stored form. Browsers
 * mark bold as <b>, <strong> or a style; all are read the same way, and every
 * other tag or attribute is dropped.
 */
export function readEditor(root: Node): string {
  const runs: RichRun[] = [];
  const add = (text: string, style: Style) => {
    if (!text) return;
    const last = runs[runs.length - 1];
    if (
      last &&
      last.bold === style.bold &&
      last.italic === style.italic &&
      last.underline === style.underline
    )
      last.text += text;
    else runs.push({ text, ...style });
  };
  const written = () => runs.map((run) => run.text).join("");
  const walk = (node: Node, style: Style) => {
    if (node.nodeType === 3) {
      // The editing box keeps line breaks as typed: a browser writes them either as a
      // line-break element or as a newline inside the text.
      add((node.nodeValue ?? "").replace(/\u00a0/g, " ").replace(/\r\n?/g, "\n"), style);
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as HTMLElement;
    const tag = element.tagName;
    if (tag === "BR") {
      add("\n", style);
      return;
    }
    if (tag === "SCRIPT" || tag === "STYLE") return;
    const weight = element.style?.fontWeight ?? "";
    const next: Style = {
      bold:
        (style.bold ||
          tag === "B" ||
          tag === "STRONG" ||
          weight === "bold" ||
          Number(weight) >= 600) &&
        weight !== "normal",
      italic: style.italic || tag === "I" || tag === "EM" || element.style?.fontStyle === "italic",
      underline:
        style.underline ||
        tag === "U" ||
        (element.style?.textDecoration ?? "").includes("underline") ||
        (element.style?.textDecorationLine ?? "").includes("underline"),
    };
    // A block starts on its own line.
    if (blocks.has(tag) && written() && !written().endsWith("\n")) add("\n", style);
    element.childNodes.forEach((child) => walk(child, next));
  };
  root.childNodes.forEach((child) => walk(child, { bold: false, italic: false, underline: false }));
  // A browser leaves one closing line break in an editing box; it is not part of the text.
  const last = runs[runs.length - 1];
  if (last) last.text = last.text.replace(/\n+$/, "");
  return writeRich(runs);
}
