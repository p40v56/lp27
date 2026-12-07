import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { guestCopy } from "@/lib/guest-copy";
import { insidePlan, seatLayout, tablePositions } from "@/lib/wedding-rules";
import type { InvitationData } from "@/lib/wedding.functions";
import type { WeddingLocale } from "@/lib/wedding-copy";

export type SeatingData = {
  tables: InvitationData["tables"];
  seats: InvitationData["seats"];
  group: Pick<InvitationData["group"], "id">;
  settings: Pick<InvitationData["settings"], "seatingPublished" | "seatingDate"> & {
    // Absent from a plan saved on the device before places were chosen one by one.
    seatPositions?: Record<string, number>;
  };
};

type Table = SeatingData["tables"][number];
type Seat = SeatingData["seats"][number];
export type SeatPick = { tableId: string; index: number };

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The ring of places grows with the table, so places never touch each other. */
function tableSize(capacity: number) {
  const ring = Math.max(48, Math.ceil((capacity * 21) / (2 * Math.PI)));
  return { ring, disc: 2 * (ring - 15) };
}

/**
 * The room as the administrators laid it out. Every table is drawn with one dot
 * per place around it. The viewing group's places are in their own colour; any
 * place can be pressed to learn who sits there. With `onMove`, tables can be
 * dragged, or moved with the arrow keys.
 */
export function FloorPlan({
  tables,
  seats,
  positions,
  ownGroupId,
  selected,
  picked = null,
  foundGuestId = "",
  onTable,
  onSeat,
  onMove,
  label,
  freeLabel,
  placeLabel,
}: {
  tables: Table[];
  seats: Seat[];
  positions: Record<string, number>;
  ownGroupId?: string;
  selected: string;
  picked?: SeatPick | null;
  foundGuestId?: string;
  onTable: (tableId: string) => void;
  onSeat: (tableId: string, index: number, occupant: Seat | null) => void;
  onMove?: (tableId: string, x: number, y: number) => unknown;
  label: string;
  freeLabel: string;
  placeLabel: string;
}) {
  const placed = useMemo(() => tablePositions(tables), [tables]);
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({});
  const scroller = useRef<HTMLDivElement>(null);
  const plan = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: string;
    startX: number;
    startY: number;
    origin: { x: number; y: number };
    active: boolean;
  } | null>(null);
  const dragged = useRef(false);
  const keyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saved = tables.map((t) => `${t.id}:${t.x}:${t.y}`).join("|");
  // Once the saved positions arrive, they replace the ones held during a move.
  useEffect(() => setMoved({}), [saved]);
  useEffect(
    () => () => {
      if (keyTimer.current) clearTimeout(keyTimer.current);
    },
    [],
  );
  // On a phone the room is wider than the screen: open it on the group's first table.
  useEffect(() => {
    const box = scroller.current;
    const first = box?.querySelector<HTMLElement>('.floor-table[data-own="true"]');
    if (box && first) box.scrollLeft = first.offsetLeft - box.clientWidth / 2;
  }, [ownGroupId, saved]);

  const spotOf = (id: string) => moved[id] ?? placed.find((p) => p.id === id) ?? { x: 50, y: 50 };

  function pointerSpot(event: PointerEvent, from: NonNullable<typeof drag.current>) {
    const box = plan.current?.getBoundingClientRect();
    if (!box || !box.width || !box.height) return from.origin;
    return insidePlan(
      from.origin.x + ((event.clientX - from.startX) / box.width) * 100,
      from.origin.y + ((event.clientY - from.startY) / box.height) * 100,
    );
  }
  function moveWithKeys(event: KeyboardEvent, id: string) {
    if (!onMove) return;
    const step =
      { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ??
      null;
    if (!step) return;
    event.preventDefault();
    const now = spotOf(id);
    const next = insidePlan(now.x + (step[0] ?? 0), now.y + (step[1] ?? 0));
    setMoved((all) => ({ ...all, [id]: next }));
    // Saved once the keys rest, not at every step.
    if (keyTimer.current) clearTimeout(keyTimer.current);
    keyTimer.current = setTimeout(() => void onMove(id, next.x, next.y), 600);
  }

  return (
    <div className="floor-plan-scroll" ref={scroller}>
      <div className="floor-plan" role="group" aria-label={label} ref={plan}>
        {tables.map((table) => {
          const spot = spotOf(table.id);
          const seated = seats.filter((s) => s.table_id === table.id);
          const layout = seatLayout(table.capacity, seated, positions);
          const own = seated.some((s) => s.group_id === ownGroupId);
          const { ring, disc } = tableSize(table.capacity);
          const pickedHere = picked?.tableId === table.id ? picked.index : -1;
          return (
            <div
              key={table.id}
              id={`plan-${table.id}`}
              className="floor-table"
              data-own={own}
              data-selected={selected === table.id}
              style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
            >
              <button
                type="button"
                className="floor-table-disc"
                data-movable={!!onMove}
                aria-pressed={selected === table.id}
                aria-label={`${table.name}, ${seated.length}/${table.capacity}`}
                style={{ width: disc, height: disc }}
                onClick={() => {
                  if (dragged.current) {
                    dragged.current = false;
                    return;
                  }
                  onTable(table.id);
                }}
                onKeyDown={(event) => moveWithKeys(event, table.id)}
                onPointerDown={(event) => {
                  if (!onMove || event.button !== 0) return;
                  drag.current = {
                    id: table.id,
                    startX: event.clientX,
                    startY: event.clientY,
                    origin: spot,
                    active: false,
                  };
                  event.currentTarget.setPointerCapture?.(event.pointerId);
                }}
                onPointerMove={(event) => {
                  const current = drag.current;
                  if (!current) return;
                  const far =
                    Math.hypot(event.clientX - current.startX, event.clientY - current.startY) > 5;
                  if (!current.active && !far) return;
                  current.active = true;
                  setMoved((all) => ({ ...all, [current.id]: pointerSpot(event, current) }));
                }}
                onPointerUp={(event) => {
                  const current = drag.current;
                  drag.current = null;
                  if (!current?.active || !onMove) return;
                  // The press that ends a move is not a press on the table.
                  dragged.current = true;
                  const next = pointerSpot(event, current);
                  setMoved((all) => ({ ...all, [current.id]: next }));
                  void onMove(current.id, next.x, next.y);
                }}
                onPointerCancel={() => {
                  drag.current = null;
                }}
              >
                <span className="floor-table-name">{table.name}</span>
                <span className="floor-table-count">
                  {seated.length}/{table.capacity}
                </span>
              </button>
              {layout.map((occupant, index) => {
                const angle = (index / table.capacity) * 2 * Math.PI - Math.PI / 2;
                const left = Math.round(Math.cos(angle) * ring);
                const top = Math.round(Math.sin(angle) * ring);
                const name = occupant
                  ? `${occupant.guest_name} — ${table.name}`
                  : `${freeLabel} — ${table.name}, ${placeLabel} ${index + 1}`;
                return (
                  <button
                    key={index}
                    type="button"
                    className="floor-seat"
                    data-state={
                      !occupant ? "free" : occupant.group_id === ownGroupId ? "own" : "taken"
                    }
                    data-found={!!occupant && occupant.guest_id === foundGuestId}
                    aria-pressed={pickedHere === index}
                    aria-label={name}
                    title={name}
                    style={{ left, top }}
                    onClick={() => onSeat(table.id, index, occupant)}
                  />
                );
              })}
              {pickedHere >= 0 && pickedHere < layout.length && (
                <span
                  className="floor-bubble"
                  data-below={spot.y < 30}
                  data-edge={spot.x < 22 ? "start" : spot.x > 78 ? "end" : "middle"}
                  style={{
                    left: Math.round(
                      Math.cos((pickedHere / table.capacity) * 2 * Math.PI - Math.PI / 2) * ring,
                    ),
                    top: Math.round(
                      Math.sin((pickedHere / table.capacity) * 2 * Math.PI - Math.PI / 2) * ring,
                    ),
                  }}
                >
                  {layout[pickedHere]?.guest_name ?? freeLabel}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Seating({ data, locale }: { data: SeatingData; locale: WeddingLocale }) {
  const copy = guestCopy[locale];
  const positions = data.settings.seatPositions ?? {};
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const [picked, setPicked] = useState<SeatPick | null>(null);
  const [found, setFound] = useState("");
  const own = data.seats.filter((s) => s.group_id === data.group.id);
  const needle = search.trim().toLocaleLowerCase();
  const tableName = (id: string) => data.tables.find((t) => t.id === id)?.name ?? "";
  const people = needle
    ? data.seats
        .filter((s) => s.guest_name.toLocaleLowerCase().includes(needle))
        .sort((a, b) => a.guest_name.localeCompare(b.guest_name))
        .slice(0, 12)
    : [];
  const listed = [...data.tables]
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .filter(
      (t) =>
        !needle ||
        t.name.toLocaleLowerCase().includes(needle) ||
        data.seats.some(
          (s) => s.table_id === t.id && s.guest_name.toLocaleLowerCase().includes(needle),
        ),
    );
  const chosen = data.tables.find((t) => t.id === selected);
  const chosenSeat =
    chosen && picked?.tableId === chosen.id
      ? (seatLayout(
          chosen.capacity,
          data.seats.filter((s) => s.table_id === chosen.id),
          positions,
        )[picked.index] ?? null)
      : null;

  function show(tableId: string) {
    requestAnimationFrame(() =>
      document.getElementById(`plan-${tableId}`)?.scrollIntoView({
        behavior: reducedMotion() ? "instant" : "smooth",
        block: "center",
        inline: "center",
      }),
    );
  }
  /** Points at one person on the plan: their table, their place, their name. */
  function locate(seat: Seat) {
    const table = data.tables.find((t) => t.id === seat.table_id);
    if (!table) return;
    const index = seatLayout(
      table.capacity,
      data.seats.filter((s) => s.table_id === table.id),
      positions,
    ).findIndex((s) => s?.guest_id === seat.guest_id);
    setSelected(table.id);
    setPicked(index >= 0 ? { tableId: table.id, index } : null);
    setFound(seat.guest_id);
    show(table.id);
  }

  return (
    <section id="seating" className="wedding-section scroll-mt-24">
      <p className="section-kicker">❧</p>
      <h2 className="font-display text-4xl sm:text-5xl">{copy.table}</h2>
      {!data.settings.seatingPublished ? (
        <p className="mt-6 border-l-2 border-stationery-gold pl-5 text-muted-foreground">
          {copy.notPublished} {data.settings.seatingDate}
        </p>
      ) : (
        <>
          <ul className="my-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label={copy.ownTable}>
            {own.map((seat) => (
              <li key={seat.id}>
                <Button
                  variant="outline"
                  className="seat-card"
                  aria-pressed={found === seat.guest_id}
                  onClick={() => locate(seat)}
                >
                  <span className="font-display text-xl">{seat.guest_name}</span>
                  <span className="text-sm text-stationery-gold">{tableName(seat.table_id)}</span>
                </Button>
              </li>
            ))}
          </ul>
          <div className="mb-3 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h3 className="mb-2 font-display text-2xl">{copy.planTitle}</h3>
              <p className="text-sm text-muted-foreground">{copy.tapSeat}</p>
            </div>
            <Input
              type="search"
              className="max-w-xs"
              aria-label={copy.searchPerson}
              placeholder={copy.searchPerson}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {needle && (
            <ul className="floor-results" aria-label={copy.searchPerson}>
              {people.map((seat) => (
                <li key={seat.id}>
                  <Button variant="outline" size="sm" onClick={() => locate(seat)}>
                    {seat.guest_name}
                    <span className="text-muted-foreground">· {tableName(seat.table_id)}</span>
                  </Button>
                </li>
              ))}
              {!people.length && !listed.length && (
                <li className="text-sm text-muted-foreground">{copy.noMatch}</li>
              )}
            </ul>
          )}
          <ul className="floor-legend" aria-hidden="true">
            <li>
              <span className="floor-seat" data-state="own" />
              {copy.ownTable}
            </li>
            <li>
              <span className="floor-seat" data-state="taken" />
              {copy.seatTaken}
            </li>
            <li>
              <span className="floor-seat" data-state="free" />
              {copy.seatFree}
            </li>
          </ul>
          <FloorPlan
            tables={data.tables}
            seats={data.seats}
            positions={positions}
            ownGroupId={data.group.id}
            selected={selected}
            picked={picked}
            foundGuestId={found}
            onTable={(id) => {
              setPicked(null);
              setFound("");
              setSelected((current) => (current === id ? "" : id));
            }}
            onSeat={(tableId, index, occupant) => {
              setSelected(tableId);
              setPicked({ tableId, index });
              setFound(occupant?.guest_id ?? "");
            }}
            label={copy.allTables}
            freeLabel={copy.seatFree}
            placeLabel={copy.place}
          />
          {chosen && (
            <div className="floor-detail" role="status">
              {picked?.tableId === chosen.id && (
                <p className="font-display text-3xl">{chosenSeat?.guest_name ?? copy.seatFree}</p>
              )}
              <h4 className="font-display text-2xl">
                {chosen.name}
                {picked?.tableId === chosen.id && (
                  <span className="text-base text-muted-foreground">
                    {" "}
                    · {copy.place} {picked.index + 1}
                  </span>
                )}
              </h4>
              <TableNames seats={data.seats} tableId={chosen.id} ownGroupId={data.group.id} />
            </div>
          )}
          <h3 className="mb-5 mt-10 font-display text-2xl">{copy.listTitle}</h3>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {listed.map((t) => {
              const highlighted = own.some((s) => s.table_id === t.id);
              return (
                <article
                  key={t.id}
                  className={`seating-table ${highlighted || selected === t.id ? "seating-table-own" : ""}`}
                >
                  <h4 className="font-display text-2xl">{t.name}</h4>
                  {highlighted && <p className="my-2 text-xs text-primary">{copy.ownTable}</p>}
                  <TableNames seats={data.seats} tableId={t.id} ownGroupId={data.group.id} />
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

function TableNames({
  seats,
  tableId,
  ownGroupId,
}: {
  seats: Seat[];
  tableId: string;
  ownGroupId: string;
}) {
  return (
    <ul className="mt-4 space-y-2">
      {seats
        .filter((s) => s.table_id === tableId)
        .map((s) => (
          <li
            key={s.id}
            className={`text-sm ${s.group_id === ownGroupId ? "font-semibold text-primary" : "text-muted-foreground"}`}
          >
            {s.guest_name}
          </li>
        ))}
    </ul>
  );
}
