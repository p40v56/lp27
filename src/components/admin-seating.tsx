import { useState, type FormEvent } from "react";
import { Plus, Save, Trash2, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Field, Choice } from "./wedding-fields";
import { FloorPlan, type SeatPick } from "./seating-plan";
import { readSettings } from "@/lib/wedding-settings";
import { freeTableSpot, readSeatPositions, seatLayout } from "@/lib/wedding-rules";
import type { ManagementData, ManageInput } from "@/lib/wedding.functions";

type Act = (input: ManageInput) => Promise<boolean>;

/**
 * The room plan, as guests will see it. Tables are dragged into place; each
 * has one dot per place, and pressing a dot chooses who sits there.
 * Publishing changes only that one setting, leaving every other setting as it is.
 */
export function SeatingManager({
  data,
  act,
  busy,
}: {
  data: ManagementData;
  act: Act;
  busy: boolean;
}) {
  const settings = readSettings(data.settings);
  const positions = readSeatPositions(data.settings);
  const [newName, setNewName] = useState("");
  const [newCapacity, setNewCapacity] = useState("8");
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [capacity, setCapacity] = useState("8");
  const [seat, setSeat] = useState<SeatPick | null>(null);
  const [search, setSearch] = useState("");
  const tables = [...data.tables].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
  const tableName = (tableId: string | undefined) =>
    data.tables.find((t) => t.id === tableId)?.name ?? "";
  const seatOf = (guestId: string) => data.seats.find((s) => s.guest_id === guestId);
  const guests = data.guests
    .filter(
      (g) =>
        !g.is_plus_one || data.slots.some((s) => s.guest_id === g.id && s.state === "registered"),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  const unseated = guests.filter((g) => !seatOf(g.id)).length;
  const edited = data.tables.find((t) => t.id === id);

  // The place being filled, and who sits there now.
  const seatTable = data.tables.find((t) => t.id === seat?.tableId);
  const occupant =
    seat && seatTable
      ? (seatLayout(
          seatTable.capacity,
          data.seats.filter((s) => s.table_id === seatTable.id),
          positions,
        )[seat.index] ?? null)
      : null;
  const needle = search.trim().toLocaleLowerCase();
  const candidates = guests
    .filter((g) => g.id !== occupant?.guest_id && g.name.toLocaleLowerCase().includes(needle))
    // Guests without a table come first: they are the ones still to place.
    .sort((a, b) => Number(!!seatOf(a.id)) - Number(!!seatOf(b.id)));

  function edit(tableId: string) {
    const table = data.tables.find((t) => t.id === tableId);
    if (!table || tableId === id) {
      setId("");
      return;
    }
    setId(table.id);
    setName(table.name);
    setCapacity(String(table.capacity));
  }
  async function add(e: FormEvent) {
    e.preventDefault();
    const saved = await act({
      kind: "table",
      name: newName,
      capacity: Number(newCapacity),
      ...freeTableSpot(data.tables),
    });
    if (saved) setNewName("");
  }
  async function update(e: FormEvent) {
    e.preventDefault();
    if (!edited) return;
    await act({
      kind: "table",
      id: edited.id,
      name,
      capacity: Number(capacity),
      x: edited.x,
      y: edited.y,
    });
  }
  async function remove() {
    if (!edited) return;
    const seated = data.seats.filter((s) => s.table_id === edited.id).length;
    const warning = seated
      ? ` Les ${seated} invité(s) qui y sont placés redeviennent sans table.`
      : "";
    if (!window.confirm(`Supprimer la table « ${edited.name} » ?${warning}`)) return;
    if (await act({ kind: "deleteTable", id: edited.id })) setId("");
  }
  async function assign(guestId: string) {
    if (!seat) return;
    const saved = await act({
      kind: "seat",
      guestId,
      tableId: seat.tableId,
      position: seat.index,
      ...(occupant ? { replace: occupant.guest_id } : {}),
    });
    if (saved) closeSeat();
  }
  async function free() {
    if (!occupant) return;
    if (await act({ kind: "seat", guestId: occupant.guest_id, tableId: null })) closeSeat();
  }
  function closeSeat() {
    setSeat(null);
    setSearch("");
  }

  return (
    <section>
      <h2 className="font-display text-3xl">Le placement</h2>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button
          variant={settings.seatingPublished ? "secondary" : "outline"}
          disabled={busy}
          onClick={() =>
            act({ kind: "settings", values: { seatingPublished: !settings.seatingPublished } })
          }
        >
          {settings.seatingPublished ? "Masquer le placement" : "Publier le placement"}
        </Button>
        <Button
          variant="outline"
          onClick={async () => {
            const QR = await import("qrcode");
            const url = await QR.toDataURL(`${window.location.origin}/reponse#seating`, {
              width: 1024,
            });
            const a = document.createElement("a");
            a.href = url;
            a.download = "acces-au-placement.png";
            a.click();
          }}
        >
          QR du lieu
        </Button>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        {unseated} invité(s) sans table · le mode jour J se règle dans l’onglet Réglages.
      </p>

      <form onSubmit={add} className="mt-8 flex flex-wrap items-end gap-4 border-y py-6">
        <Field label="Nom de la nouvelle table">
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            maxLength={100}
            required
          />
        </Field>
        <Field label="Nombre de places">
          <Input
            type="number"
            className="w-28"
            value={newCapacity}
            min={1}
            max={40}
            onChange={(e) => setNewCapacity(e.target.value)}
            required
          />
        </Field>
        <Button disabled={busy}>
          <Plus />
          Ajouter la table
        </Button>
      </form>

      <p className="my-4 text-sm text-muted-foreground">
        Faites glisser une table pour la déplacer (ou les flèches du clavier). Cliquez un point pour
        choisir qui s’y assoit. Cliquez le centre d’une table pour la renommer, changer son nombre
        de places ou la supprimer.
      </p>
      <FloorPlan
        tables={data.tables}
        seats={data.seats}
        positions={positions}
        selected={id}
        picked={seat}
        onTable={edit}
        onSeat={(tableId, index) => setSeat({ tableId, index })}
        onMove={(tableId, x, y) => {
          const table = data.tables.find((t) => t.id === tableId);
          if (!table || (table.x === x && table.y === y)) return;
          return act({
            kind: "table",
            id: table.id,
            name: table.name,
            capacity: table.capacity,
            x,
            y,
          });
        }}
        label="Plan de salle"
        freeLabel="Place libre"
        placeLabel="place"
      />

      {edited && (
        <form onSubmit={update} className="floor-detail flex flex-wrap items-end gap-4">
          <Field label="Nom de la table">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              required
            />
          </Field>
          <Field label="Nombre de places">
            <Input
              type="number"
              className="w-28"
              value={capacity}
              min={Math.max(1, data.seats.filter((s) => s.table_id === edited.id).length)}
              max={40}
              onChange={(e) => setCapacity(e.target.value)}
              required
            />
          </Field>
          <Button disabled={busy}>
            <Save />
            Enregistrer la table
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void remove()}>
            <Trash2 />
            Supprimer la table
          </Button>
        </form>
      )}

      <Dialog open={!!seat && !!seatTable} onOpenChange={(open) => !open && closeSeat()}>
        <DialogContent className="max-h-[85svh] overflow-y-auto">
          <DialogTitle>
            {seatTable?.name} · place {(seat?.index ?? 0) + 1}
          </DialogTitle>
          <DialogDescription>
            {occupant
              ? `Occupée par ${occupant.guest_name}. Choisir une autre personne la remplace ici.`
              : "Place libre. Choisissez la personne qui s’y assoit."}
          </DialogDescription>
          {occupant && (
            <Button variant="outline" disabled={busy} onClick={() => void free()}>
              <UserMinus />
              Libérer cette place
            </Button>
          )}
          <Input
            type="search"
            aria-label="Rechercher un invité"
            placeholder="Rechercher un invité"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <ul className="max-h-72 divide-y overflow-y-auto border-y">
            {candidates.map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center justify-between gap-3 px-2 py-2 text-start text-sm hover:bg-accent disabled:opacity-50"
                  disabled={busy}
                  onClick={() => void assign(g.id)}
                >
                  <span>{g.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {seatOf(g.id) ? `déjà à ${tableName(seatOf(g.id)?.table_id)}` : "sans table"}
                  </span>
                </button>
              </li>
            ))}
            {!candidates.length && (
              <li className="py-3 text-sm text-muted-foreground">Aucun invité ne correspond.</li>
            )}
          </ul>
        </DialogContent>
      </Dialog>

      <h3 className="mb-2 mt-10 font-display text-2xl">Liste des invités</h3>
      <p className="mb-4 text-sm text-muted-foreground">
        Pour aller vite : choisissez ici la table de chacun, la place se règle ensuite sur le plan.
      </p>
      <div className="divide-y">
        {guests.map((g) => (
          <div key={g.id} className="grid items-center gap-3 py-3 sm:grid-cols-[1fr_240px]">
            <p className="text-sm">{g.name}</p>
            <Choice
              label={`Table de ${g.name}`}
              value={seatOf(g.id)?.table_id ?? "none"}
              onChange={(v) =>
                act({ kind: "seat", guestId: g.id, tableId: v === "none" ? null : v })
              }
              options={[
                { value: "none", label: "Non placé" },
                ...tables.map((t) => ({
                  value: t.id,
                  label: `${t.name} (${data.seats.filter((s) => s.table_id === t.id).length}/${t.capacity})`,
                })),
              ]}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
