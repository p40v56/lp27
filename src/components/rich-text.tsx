import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Bold, CornerDownLeft, Italic, Underline } from "lucide-react";
import { parseRich, readEditor, type RichRun } from "@/lib/rich-text";

function lines(text: string) {
  return text.split("\n").map((line, index) => (
    <Fragment key={index}>
      {index > 0 && <br />}
      {line}
    </Fragment>
  ));
}

function styled(run: RichRun, key: number) {
  let node: ReactNode = lines(run.text);
  if (run.underline) node = <u>{node}</u>;
  if (run.italic) node = <em>{node}</em>;
  if (run.bold) node = <strong>{node}</strong>;
  return <Fragment key={key}>{node}</Fragment>;
}

/** Shows formatted text. The page builds its own elements: stored text is never used as HTML. */
export function RichText({ value }: { value: string }) {
  return <>{parseRich(value).map(styled)}</>;
}

const commands = [
  { command: "bold", label: "Gras", icon: Bold },
  { command: "italic", label: "Italique", icon: Italic },
  { command: "underline", label: "Souligné", icon: Underline },
] as const;

/**
 * A small editing box for the administrators: bold, italic, underline and line
 * breaks, shown as they will appear. Give it a new `key` to load another text.
 */
export function RichTextEditor({
  value,
  onChange,
  label,
  dir = "ltr",
  limit,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  dir?: "ltr" | "rtl";
  limit: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Record<string, boolean>>({});
  const [length, setLength] = useState(() => value.length);

  // The box is filled once, with elements built here, then left to the browser.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    element.replaceChildren();
    for (const run of parseRich(value)) {
      let node: Node = document.createDocumentFragment();
      run.text.split("\n").forEach((line, index) => {
        if (index > 0) node.appendChild(document.createElement("br"));
        if (line) node.appendChild(document.createTextNode(line));
      });
      for (const [on, tag] of [
        [run.underline, "u"],
        [run.italic, "i"],
        [run.bold, "b"],
      ] as const) {
        if (!on) continue;
        const wrapper = document.createElement(tag);
        wrapper.appendChild(node);
        node = wrapper;
      }
      element.appendChild(node);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function refresh() {
    const state: Record<string, boolean> = {};
    for (const { command } of commands) {
      try {
        state[command] = document.queryCommandState(command);
      } catch {
        state[command] = false;
      }
    }
    setActive(state);
  }
  function publish() {
    if (!box.current) return;
    const text = readEditor(box.current);
    setLength(text.length);
    onChange(text);
    refresh();
  }
  function run(command: string, argument?: string) {
    box.current?.focus();
    document.execCommand(command, false, argument);
    publish();
  }

  return (
    <div className="rich-editor">
      <div className="rich-editor-tools" role="toolbar" aria-label={`Mise en forme : ${label}`}>
        {commands.map(({ command, label: name, icon: Icon }) => (
          <button
            key={command}
            type="button"
            className="rich-editor-tool"
            aria-label={name}
            title={name}
            aria-pressed={active[command] ?? false}
            // Keeps the selection in the text while the button is pressed.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run(command)}
          >
            <Icon className="size-4" />
          </button>
        ))}
        <button
          type="button"
          className="rich-editor-tool"
          aria-label="Retour à la ligne"
          title="Retour à la ligne (touche Entrée)"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => run("insertLineBreak")}
        >
          <CornerDownLeft className="size-4" />
        </button>
        <span className="rich-editor-count" data-over={length > limit}>
          {length} / {limit}
        </span>
      </div>
      <div
        ref={box}
        className="rich-editor-box"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        dir={dir}
        onInput={publish}
        onKeyUp={refresh}
        onMouseUp={refresh}
        onFocus={refresh}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          // One line break in every browser, instead of a new paragraph.
          e.preventDefault();
          run("insertLineBreak");
        }}
        onPaste={(e) => {
          // Pasted text arrives without the formatting of where it came from.
          e.preventDefault();
          run("insertText", e.clipboardData.getData("text/plain"));
        }}
      />
    </div>
  );
}
