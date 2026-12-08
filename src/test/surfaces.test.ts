import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// Rules that only the stylesheet holds: read as text, since the test browser applies no layout.
const css = readFileSync("src/styles.css", "utf8");
const root = /:root \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
const token = (name: string) => new RegExp(`--${name}:\\s*([^;]+);`).exec(root)?.[1]?.trim();

describe("Surfaces of the site", () => {
  it("uses one colour for the page, the cards, the lists and the invitation paper", () => {
    const page = token("background");
    expect(page).toBe("oklch(1 0 0)");
    expect(token("card")).toBe(page);
    expect(token("popover")).toBe(page);
    // The paper is the page's own colour: a panel, a field or a button filled with either never shows as a rectangle.
    expect(/--invitation-paper:\s*([^;]+);/.exec(css)?.[1]?.trim()).toBe("var(--background)");
  });

  it("gives the administration one paper of its own, for its pages, cards, lists and dialogs", () => {
    const admin =
      /:root:has\(\.admin-shell\),\n\.admin-shell \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    const own = (name: string) => new RegExp(`--${name}:\\s*([^;]+);`).exec(admin)?.[1]?.trim();
    expect(own("admin-paper")).toMatch(/^oklch\(/);
    for (const name of ["background", "card", "popover", "invitation-paper"])
      expect(own(name), name).toBe("var(--admin-paper)");
    // The side menu, the top bar and the page are drawn on that paper: none has a ground of its own.
    for (const rule of [".admin-side", ".admin-top", ".admin-page", ".admin-nav-item"]) {
      const body = new RegExp(`\\n${rule.replace(".", "\\.")} \\{([^}]*)\\}`).exec(css)?.[1];
      expect(body, rule).toBeTruthy();
      expect(body, rule).not.toMatch(/background: (?!none)/);
    }
  });

  it("paints nothing of another shade behind the reply's rows, choices and moments", () => {
    for (const rule of [
      ".reply-card",
      ".reply-card-body",
      ".reply-row",
      ".reply-row-body",
      ".reply-seg",
      ".reply-moments",
      ".reply-contact",
      ".reply-badge",
    ]) {
      const body = new RegExp(`\\n${rule.replace(".", "\\.")} \\{([^}]*)\\}`).exec(css)?.[1];
      expect(body, rule).toBeTruthy();
      expect(body, rule).not.toMatch(/background/);
    }
    expect(css).not.toMatch(/\.reply-card:nth-child/);
    // The one ground filled on purpose: the choice taken.
    expect(css).toMatch(
      /\.reply-seg button\[aria-pressed="true"\] \{ background: var\(--primary\);/,
    );
  });

  it("sizes the garden behind private pages on the whole window, scrollbar included", () => {
    const art = /\n\.invitation-shell-art \{([^}]*)\}/.exec(css)?.[1] ?? "";
    // A width in % follows the scrollbar, which a list or a dialog hides: the picture would be redrawn larger.
    expect(art).toMatch(/width: 100vw;/);
    expect(art).toMatch(/max-width: none;/);
    expect(art).not.toMatch(/inset: 0/);
  });
});
