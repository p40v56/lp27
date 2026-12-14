import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SpaceCrest, SpaceTabs } from "@/components/space-tabs";
import { monogram } from "@/lib/monogram";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
afterEach(cleanup);

const menu: [string, string][] = [
  ["itinerary", "Le programme"],
  ["replies", "Votre réponse"],
  ["dresscode", "Dress code"],
  ["playlist", "Vos chansons"],
  ["seating", "Trouver ma table"],
];
const actions = () => ({
  onCard: vi.fn(),
  onPage: vi.fn(),
  onLocale: vi.fn(),
  onPrivacy: vi.fn(),
  onSignOut: vi.fn(),
});
const bar = () => within(screen.getByRole("navigation", { name: "Menu" }));

describe("The couple's initials", () => {
  it("takes the first letter of each of two names", () => {
    expect(monogram("Camille et Alex")).toEqual(["C", "A"]);
    expect(monogram("élise & hugo")).toEqual(["É", "H"]);
    expect(monogram("Camille and Alex")).toEqual(["C", "A"]);
    expect(monogram("سمر و نبيل")).toEqual(["س", "ن"]);
  });

  it("gives nothing when the names are not two names", () => {
    expect(monogram("")).toBeNull();
    expect(monogram("Camille")).toBeNull();
    expect(monogram("Camille, Alex et Sam et Lou")).toBeNull();
    const { container } = render(<SpaceCrest names="Camille" />);
    expect(container.querySelector(".space-crest-letters")).toBeNull();
    cleanup();
    const crest = render(<SpaceCrest names="Camille et Alex" />).container;
    expect(crest.querySelector(".space-crest-letters")?.textContent).toBe("C&A");
  });
});

describe("The menu of a phone or a tablet", () => {
  it("offers the card, the programme, the reply, and the rest under More", () => {
    const act = actions();
    render(<SpaceTabs locale="fr" current="itinerary" menu={menu} privacy {...act} />);
    expect(
      bar()
        .getAllByRole("button")
        .map((tab) => tab.textContent),
    ).toEqual(["Faire-part", "Programme", "Réponse", "Plus"]);
    expect(bar().getByRole("button", { name: "Programme" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    fireEvent.click(bar().getByRole("button", { name: "Faire-part" }));
    expect(act.onCard).toHaveBeenCalledOnce();
    fireEvent.click(bar().getByRole("button", { name: "Réponse" }));
    expect(act.onPage).toHaveBeenCalledExactlyOnceWith("replies");
    // The other pages are not on screen until More is pressed.
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens the other pages, the language and the way out in a sheet", () => {
    const act = actions();
    render(<SpaceTabs locale="fr" current="seating" menu={menu} privacy {...act} />);
    // The page shown is one of the others: More is the tab marked.
    expect(bar().getByRole("button", { name: "Plus" })).toHaveAttribute("data-active", "true");
    fireEvent.click(bar().getByRole("button", { name: "Plus" }));
    const sheet = within(screen.getByRole("dialog", { name: "Autres rubriques" }));
    expect(
      within(sheet.getByRole("list"))
        .getAllByRole("button")
        .map((entry) => entry.textContent),
    ).toEqual(["Dress code", "Vos chansons", "Trouver ma table"]);
    expect(sheet.getByRole("button", { name: "Trouver ma table" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    fireEvent.change(sheet.getByLabelText("Langue"), { target: { value: "ar" } });
    expect(act.onLocale).toHaveBeenCalledExactlyOnceWith("ar");
    fireEvent.click(sheet.getByRole("button", { name: "Dress code" }));
    expect(act.onPage).toHaveBeenCalledExactlyOnceWith("dresscode");
    // Choosing a page closes the sheet.
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("carries the privacy page and the sign-out, and closes on demand", () => {
    const act = actions();
    render(<SpaceTabs locale="en" current="card" menu={menu} privacy {...act} />);
    fireEvent.click(bar().getByRole("button", { name: "More" }));
    const sheet = within(screen.getByRole("dialog", { name: "More pages" }));
    fireEvent.click(sheet.getByRole("button", { name: "Sign out" }));
    expect(act.onSignOut).toHaveBeenCalledOnce();
    fireEvent.click(bar().getByRole("button", { name: "More", hidden: true }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "More pages" })).getByRole("button", {
        name: "Close",
      }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(act.onPrivacy).not.toHaveBeenCalled();
  });

  it("leaves out the privacy page and the sign-out where they do not apply", () => {
    const { onSignOut: _none, ...act } = actions();
    render(<SpaceTabs locale="fr" current="card" menu={menu} privacy={false} {...act} />);
    fireEvent.click(bar().getByRole("button", { name: "Plus" }));
    const sheet = within(screen.getByRole("dialog"));
    expect(sheet.queryByRole("button", { name: "Déconnexion" })).toBeNull();
    expect(sheet.queryByRole("button", { name: "Confidentialité" })).toBeNull();
  });
});
