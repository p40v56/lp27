import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SeatingManager } from "@/components/admin-seating";
import {
  freeTableSpot,
  insidePlan,
  readSeatPositions,
  replyStats,
  seatLayout,
} from "@/lib/wedding-rules";
import { ReplyStats } from "@/components/admin-stats";
import type { ManagementData } from "@/lib/wedding.functions";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

// jsdom has no pointer events: a mouse event carries the same coordinates.
class TestPointerEvent extends MouseEvent {
  pointerId = 1;
}
vi.stubGlobal("PointerEvent", TestPointerEvent);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const seat = (guest: string, name: string) => ({ guest_id: guest, guest_name: name });

describe("Places around a table", () => {
  it("gives a chosen place to its guest and the free places to the others in turn", () => {
    const layout = seatLayout(6, [seat("a", "Alex"), seat("b", "Bruno"), seat("c", "Camille")], {
      c: 4,
      a: 0,
    });
    expect(layout.map((s) => s?.guest_name ?? null)).toEqual([
      "Alex",
      "Bruno",
      null,
      null,
      "Camille",
      null,
    ]);
  });

  it("ignores a place that no longer exists or is claimed twice", () => {
    const layout = seatLayout(3, [seat("a", "Alex"), seat("b", "Bruno")], { a: 2, b: 2 });
    expect(layout.map((s) => s?.guest_name ?? null)).toEqual(["Bruno", null, "Alex"]);
    expect(seatLayout(2, [seat("a", "Alex")], { a: 7 }).map((s) => s?.guest_name ?? null)).toEqual([
      "Alex",
      null,
    ]);
  });

  it("reads saved places and refuses anything else", () => {
    expect(readSeatPositions({ seat_positions: { a: 3, b: "2", c: -1, d: 2.5, e: 40 } })).toEqual({
      a: 3,
    });
    expect(readSeatPositions({})).toEqual({});
  });

  it("keeps tables inside the plan and finds room for a new one", () => {
    expect(insidePlan(-20, 140)).toEqual({ x: 9, y: 86 });
    expect(freeTableSpot([])).toEqual({ x: 14, y: 20 });
    expect(freeTableSpot([{ x: 14, y: 20 }])).toEqual({ x: 32, y: 20 });
  });
});

describe("Seating for the administrators", () => {
  const group = "10000000-0000-4000-8000-000000000001";
  const guest = (id: string, name: string) => ({
    id,
    name,
    group_id: group,
    is_plus_one: false,
  });
  const data = {
    settings: { seat_positions: { g1: 2 } },
    tables: [
      { id: "t1", name: "Cèdre", capacity: 4, x: 30, y: 40 },
      { id: "t2", name: "Olivier", capacity: 4, x: 70, y: 60 },
    ],
    seats: [
      { id: "s1", table_id: "t1", guest_id: "g1", guest_name: "Camille Exemple", group_id: group },
    ],
    guests: [
      guest("g1", "Camille Exemple"),
      guest("g2", "Alex Exemple"),
      guest("g3", "Sami Autre"),
    ],
    slots: [],
  } as unknown as ManagementData;

  it("seats a guest on the place that is pressed", async () => {
    const act = vi.fn().mockResolvedValue(true);
    render(<SeatingManager data={data} act={act} busy={false} />);
    expect(screen.getByText(/2 invité\(s\) sans table/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Place libre — Cèdre, place 1" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Cèdre · place 1")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByRole("searchbox"), { target: { value: "sami" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Sami Autre/ }));
    expect(act).toHaveBeenCalledExactlyOnceWith({
      kind: "seat",
      guestId: "g3",
      tableId: "t1",
      position: 0,
    });
  });

  it("replaces or frees the guest who holds a place", () => {
    const act = vi.fn().mockResolvedValue(true);
    render(<SeatingManager data={data} act={act} busy={false} />);
    // Camille was given the third place.
    fireEvent.click(screen.getByRole("button", { name: "Camille Exemple — Cèdre" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Cèdre · place 3")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: /Alex Exemple/ }));
    expect(act).toHaveBeenLastCalledWith({
      kind: "seat",
      guestId: "g2",
      tableId: "t1",
      position: 2,
      replace: "g1",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Libérer cette place" }));
    expect(act).toHaveBeenLastCalledWith({ kind: "seat", guestId: "g1", tableId: null });
  });

  it("moves a table by dragging it and saves where it was dropped", () => {
    const act = vi.fn().mockResolvedValue(true);
    const { container } = render(<SeatingManager data={data} act={act} busy={false} />);
    const plan = container.querySelector(".floor-plan") as HTMLElement;
    vi.spyOn(plan, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 750,
      right: 1000,
      bottom: 750,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    const table = screen.getByRole("button", { name: "Cèdre, 1/4" });
    fireEvent.pointerDown(table, { button: 0, clientX: 300, clientY: 300 });
    fireEvent.pointerMove(table, { clientX: 500, clientY: 450 });
    expect(container.querySelector("#plan-t1")).toHaveStyle({ left: "50%", top: "60%" });
    fireEvent.pointerUp(table, { clientX: 500, clientY: 450 });
    expect(act).toHaveBeenCalledExactlyOnceWith({
      kind: "table",
      id: "t1",
      name: "Cèdre",
      capacity: 4,
      x: 50,
      y: 60,
    });
    // The press that ends the move does not open the table's form.
    fireEvent.click(table);
    expect(screen.queryByLabelText("Nom de la table")).toBeNull();
  });

  it("adds a table away from the others, edits and deletes one", async () => {
    const act = vi.fn().mockResolvedValue(true);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<SeatingManager data={data} act={act} busy={false} />);
    fireEvent.change(screen.getByLabelText("Nom de la nouvelle table"), {
      target: { value: "Jasmin" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter la table" }));
    expect(act).toHaveBeenLastCalledWith({
      kind: "table",
      name: "Jasmin",
      capacity: 8,
      x: 14,
      y: 20,
    });
    fireEvent.click(screen.getByRole("button", { name: "Olivier, 0/4" }));
    fireEvent.change(screen.getByLabelText("Nom de la table"), { target: { value: "Oliviers" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la table" }));
    expect(act).toHaveBeenLastCalledWith({
      kind: "table",
      id: "t2",
      name: "Oliviers",
      capacity: 4,
      x: 70,
      y: 60,
    });
    fireEvent.click(screen.getByRole("button", { name: "Supprimer la table" }));
    expect(act).toHaveBeenLastCalledWith({ kind: "deleteTable", id: "t2" });
  });
});

describe("Headline figures, counted in people", () => {
  const wedding = "wedding";
  const guest = (id: string, plusOne = false) => ({ id, is_plus_one: plusOne });
  const reply = (guestId: string, attending: boolean | null, event = wedding) => ({
    guest_id: guestId,
    event_id: event,
    attending,
  });
  const events = [
    { id: wedding, published: true },
    { id: "old", published: false },
  ];

  it("counts two replies when a group of three answered for two", () => {
    const stats = replyStats({
      guests: [guest("a"), guest("b"), guest("c")],
      slots: [],
      responses: [reply("a", true), reply("b", false)],
      events,
    });
    expect(stats).toMatchObject({
      invited: 3,
      received: 2,
      pending: 1,
      confirmed: 1,
      declined: 1,
    });
  });

  it("counts every additional place granted, named or not", () => {
    const stats = replyStats({
      // "p" is the companion registered on the first additional place.
      guests: [guest("a"), guest("p", true)],
      slots: [
        { state: "registered", guest_id: "p" },
        { state: "declined", guest_id: null },
        { state: "unanswered", guest_id: null },
      ],
      responses: [reply("a", true), reply("p", true)],
      events,
    });
    expect(stats).toMatchObject({
      invited: 4,
      received: 3,
      pending: 1,
      confirmed: 2,
      declined: 1,
    });
  });

  it("ignores answers to a moment that no longer asks for a reply", () => {
    const stats = replyStats({
      guests: [guest("a"), guest("b")],
      slots: [],
      responses: [reply("a", true, "old"), reply("b", null)],
      events,
    });
    expect(stats).toMatchObject({ invited: 2, received: 0, pending: 2, confirmed: 0 });
  });

  it("shows the five figures, confirmed and declining first", () => {
    render(
      <ReplyStats
        data={{
          guests: [guest("a"), guest("b"), guest("c"), guest("d")],
          slots: [{ state: "unanswered", guest_id: null }],
          responses: [reply("a", true), reply("b", true), reply("c", false)],
          events,
        }}
      />,
    );
    const figures = within(screen.getByRole("region", { name: "Chiffres clés" }));
    const value = (label: string) =>
      figures.getByText(label).parentElement?.querySelector(".reply-stat-value")?.textContent;
    expect(value("Invités confirmés")).toBe("2");
    expect(value("Invités déclinant")).toBe("1");
    expect(value("Invitations envoyées")).toBe("5");
    expect(value("Réponses reçues")).toBe("3");
    expect(value("Réponses en attente")).toBe("2");
  });
});
