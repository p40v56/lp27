import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SeatingManager } from "@/components/admin-seating";
import { FloorPlan } from "@/components/seating-plan";
import {
  freeTableSpot,
  insidePlan,
  planSpot,
  readSeatPositions,
  readSeatingPlan,
  replyStats,
  seatLayout,
} from "@/lib/wedding-rules";
import { ReplyStats } from "@/components/admin-stats";
import type { ManagementData } from "@/lib/wedding.functions";

const calls = vi.hoisted(() => ({ upload: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wedding.functions", () => ({ uploadProgrammeImage: calls.upload }));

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
  vi.unstubAllGlobals();
  calls.upload.mockReset();
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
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
      spot: { x: 50, y: 60 },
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

describe("The plan of the venue behind the tables", () => {
  const file = "seating/00000000-0000-4000-8000-000000000001";

  it("reads a saved plan and falls back to a plain one for anything else", () => {
    const plain = { image: "", ratio: 0, tableScale: 1, spots: {} };
    expect(readSeatingPlan({})).toEqual(plain);
    expect(readSeatingPlan({ seating_plan: "?" })).toEqual(plain);
    expect(
      readSeatingPlan({
        seating_plan: {
          image: file,
          ratio: 1.6,
          tableScale: 0.7,
          spots: { t1: { x: 12.34, y: 150 }, t2: { x: "3", y: 4 }, t3: null },
        },
      }),
    ).toEqual({
      image: file,
      ratio: 1.6,
      tableScale: 0.7,
      // To a tenth, with the centre of the table kept on the plan.
      spots: { t1: { x: 12.3, y: 98.5 } },
    });
    // A picture from elsewhere, or without usable proportions, is not shown; a size out of range is brought back.
    expect(readSeatingPlan({ seating_plan: { image: "programme/x", ratio: 1.5 } }).image).toBe("");
    expect(readSeatingPlan({ seating_plan: { image: file, ratio: 40 } })).toMatchObject({
      image: "",
      ratio: 0,
    });
    expect(readSeatingPlan({ seating_plan: { tableScale: 9 } }).tableScale).toBe(2);
    expect(readSeatingPlan({ seating_plan: { tableScale: 0.01 } }).tableScale).toBe(0.4);
    expect(planSpot(-5, 50.26)).toEqual({ x: 1.5, y: 50.3 });
  });

  const group = "10000000-0000-4000-8000-000000000001";
  const tables = [
    { id: "t1", name: "Cèdre", capacity: 4, x: 30, y: 40 },
    { id: "t2", name: "Olivier", capacity: 4, x: 70, y: 60 },
  ];
  const seats = [
    { id: "s1", table_id: "t1", guest_id: "g1", guest_name: "Camille Exemple", group_id: group },
  ];
  const labels = { in: "Agrandir le plan", out: "Réduire le plan", fit: "Voir tout le plan" };
  const draw = (plan?: Parameters<typeof FloorPlan>[0]["plan"]) =>
    render(
      <FloorPlan
        tables={tables}
        seats={seats}
        positions={{}}
        selected=""
        picked={{ tableId: "t1", index: 0 }}
        onTable={vi.fn()}
        onSeat={vi.fn()}
        label="Plan de salle"
        freeLabel="Place libre"
        placeLabel="place"
        zoomLabels={labels}
        {...(plan ? { plan } : {})}
      />,
    );

  it("draws the venue's picture under the tables, in its own proportions", () => {
    const { container } = draw({
      imageUrl: "https://files.example/plan.png",
      ratio: 1.6,
      tableScale: 0.5,
      spots: { t1: { x: 12.5, y: 20.5 } },
    });
    const plan = container.querySelector<HTMLElement>(".floor-plan");
    expect(plan).toHaveAttribute("data-venue", "true");
    expect(plan?.style.getPropertyValue("--floor-ratio")).toBe("1.6");
    // Every table is drawn at the size chosen for all of them.
    expect(plan?.style.getPropertyValue("--floor-scale")).toBe("0.5");
    expect(container.querySelector("img.floor-plan-art")).toHaveAttribute(
      "src",
      "https://files.example/plan.png",
    );
    // A table moved by hand stands on its exact spot; the other keeps the place saved with it.
    expect(container.querySelector("#plan-t1")).toHaveStyle({ left: "12.5%", top: "20.5%" });
    expect(container.querySelector("#plan-t2")).toHaveStyle({ left: "70%", top: "60%" });
  });

  it("stays a plain room without a picture", () => {
    const { container } = draw();
    const plan = container.querySelector<HTMLElement>(".floor-plan");
    expect(plan).toHaveAttribute("data-venue", "false");
    expect(plan?.style.getPropertyValue("--floor-ratio")).toBe("");
    expect(container.querySelector("img")).toBeNull();
    // The name of the place pressed is written on the plan, beside its table.
    expect(container.querySelector(".floor-plan > .floor-bubble")).toHaveTextContent(
      "Camille Exemple",
    );
  });

  it("zooms in and out between the whole plan and a close look", () => {
    const { container } = draw();
    const zoom = () =>
      Number(
        container.querySelector<HTMLElement>(".floor-plan")?.style.getPropertyValue("--floor-zoom"),
      );
    const closer = screen.getByRole("button", { name: "Agrandir le plan" });
    const further = screen.getByRole("button", { name: "Réduire le plan" });
    const whole = screen.getByRole("button", { name: "Voir tout le plan" });
    // It opens on the whole plan: nothing further out to go to.
    expect(zoom()).toBe(1);
    expect(further).toBeDisabled();
    expect(whole).toBeDisabled();
    fireEvent.click(closer);
    fireEvent.click(closer);
    expect(zoom()).toBe(1.69);
    expect(screen.getByText("169 %")).toBeInTheDocument();
    fireEvent.click(further);
    expect(zoom()).toBe(1.3);
    // Ctrl + wheel zooms the plan; a plain wheel is left to scroll the page.
    const frame = container.querySelector(".floor-plan-scroll") as HTMLElement;
    fireEvent.wheel(frame, { deltaY: -100 });
    expect(zoom()).toBe(1.3);
    fireEvent.wheel(frame, { deltaY: -100, ctrlKey: true });
    expect(zoom()).toBe(1.5);
    fireEvent.click(whole);
    expect(zoom()).toBe(1);
    // It never goes past six times the whole plan.
    for (let i = 0; i < 12; i++) fireEvent.click(closer);
    expect(zoom()).toBe(6);
    expect(closer).toBeDisabled();
  });

  const management = (plan?: Record<string, unknown>) =>
    ({
      settings: plan ? { seating_plan: plan } : {},
      programmeImages: { [file]: "https://files.example/plan.png" },
      tables,
      seats,
      guests: [{ id: "g1", name: "Camille Exemple", group_id: group, is_plus_one: false }],
      slots: [],
    }) as unknown as ManagementData;

  it("imports the venue's picture with its proportions", async () => {
    calls.upload.mockResolvedValue({ path: file, url: "https://files.example/new.png" });
    vi.stubGlobal("createImageBitmap", async () => ({ width: 1500, height: 1000, close() {} }));
    const act = vi.fn().mockResolvedValue(true);
    render(<SeatingManager data={management()} act={act} busy={false} />);
    expect(screen.queryByRole("button", { name: "Retirer le plan" })).toBeNull();
    const picture = new File([new Uint8Array([137, 80, 78, 71])], "plan.png", {
      type: "image/png",
    });
    fireEvent.change(screen.getByLabelText("Fichier du plan du lieu"), {
      target: { files: [picture] },
    });
    await vi.waitFor(() =>
      expect(act).toHaveBeenCalledExactlyOnceWith({ kind: "seatingPlan", image: file, ratio: 1.5 }),
    );
    expect(calls.upload).toHaveBeenCalledExactlyOnceWith({
      data: { folder: "seating", type: "image/png", base64: "iVBORw==" },
    });
  });

  it("refuses a file that is not a picture, and removes the plan on request", () => {
    const act = vi.fn().mockResolvedValue(true);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { container } = render(
      <SeatingManager data={management({ image: file, ratio: 1.6 })} act={act} busy={false} />,
    );
    // The saved picture is shown behind the tables.
    expect(container.querySelector("img.floor-plan-art")).toHaveAttribute(
      "src",
      "https://files.example/plan.png",
    );
    fireEvent.change(screen.getByLabelText("Fichier du plan du lieu"), {
      target: { files: [new File(["x"], "plan.pdf", { type: "application/pdf" })] },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Choisissez une image JPEG, PNG ou WebP.");
    expect(calls.upload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Retirer le plan" }));
    expect(act).toHaveBeenCalledExactlyOnceWith({ kind: "seatingPlan", image: "" });
  });

  it("resizes every table together and saves the size when the slider is released", async () => {
    const act = vi.fn().mockResolvedValue(true);
    const { container } = render(
      <SeatingManager data={management({ tableScale: 0.8 })} act={act} busy={false} />,
    );
    const scale = () =>
      container.querySelector<HTMLElement>(".floor-plan")?.style.getPropertyValue("--floor-scale");
    const slider = screen.getByRole("slider", { name: "Taille des tables" });
    expect(slider).toHaveValue("80");
    expect(scale()).toBe("0.8");
    // The plan follows the slider at once; nothing is saved while it moves.
    fireEvent.change(slider, { target: { value: "55" } });
    expect(scale()).toBe("0.55");
    expect(screen.getByText("55 %")).toBeInTheDocument();
    expect(act).not.toHaveBeenCalled();
    fireEvent.pointerUp(slider);
    await vi.waitFor(() =>
      expect(act).toHaveBeenCalledExactlyOnceWith({ kind: "seatingPlan", tableScale: 0.55 }),
    );
    // Released on the size already saved, it saves nothing.
    act.mockClear();
    fireEvent.change(slider, { target: { value: "80" } });
    fireEvent.pointerUp(slider);
    expect(act).not.toHaveBeenCalled();
  });

  it("saves the exact spot of a table dropped between two hundredths", () => {
    const act = vi.fn().mockResolvedValue(true);
    const { container } = render(
      <SeatingManager
        data={management({ spots: { t1: { x: 30.4, y: 40.2 } } })}
        act={act}
        busy={false}
      />,
    );
    expect(container.querySelector("#plan-t1")).toHaveStyle({ left: "30.4%", top: "40.2%" });
    const plan = container.querySelector(".floor-plan") as HTMLElement;
    vi.spyOn(plan, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 600,
      right: 1000,
      bottom: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    const table = screen.getByRole("button", { name: "Cèdre, 1/4" });
    fireEvent.pointerDown(table, { button: 0, clientX: 304, clientY: 241 });
    fireEvent.pointerMove(table, { clientX: 357, clientY: 262 });
    fireEvent.pointerUp(table, { clientX: 357, clientY: 262 });
    expect(act).toHaveBeenCalledExactlyOnceWith({
      kind: "table",
      id: "t1",
      name: "Cèdre",
      capacity: 4,
      x: 36,
      y: 44,
      spot: { x: 35.7, y: 43.7 },
    });
    // The arrow keys move it by half a hundredth.
    act.mockClear();
    fireEvent.keyDown(table, { key: "ArrowRight" });
    expect(container.querySelector("#plan-t1")).toHaveStyle({ left: "36.2%" });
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

  it("shows three cards, confirmed, awaited and declined, then the two totals", () => {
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
    expect(value("Présence confirmée")).toBe("2");
    expect(value("En attente")).toBe("2");
    expect(value("Présence déclinée")).toBe("1");
    expect(value("Personnes invitées")).toBe("5");
    expect(value("Réponses reçues")).toBe("3");
    // The three cards come in that order, each with its share of the people invited.
    const cards = [...document.querySelectorAll(".reply-stats-main .reply-stat")];
    expect(cards.map((card) => card.getAttribute("data-kind"))).toEqual([
      "confirmed",
      "pending",
      "declined",
    ]);
    expect(cards[0]).toHaveTextContent("40 % des personnes invitées");
  });
});
