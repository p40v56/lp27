import { useRef, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ImagePlus,
  LayoutDashboard,
  ListChecks,
  Map as MapIcon,
  Plus,
  Save,
  Ruler,
  Trash2,
  UserMinus,
} from "lucide-react";
import { PageHead, Panel } from "./admin-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Field, Choice } from "./wedding-fields";
import { FloorPlan, type SeatPick } from "./seating-plan";
import { readSettings } from "@/lib/wedding-settings";
import {
  freeTableSpot,
  planRatioRange,
  readSeatPositions,
  readSeatingPlan,
  seatLayout,
  tableScaleRange,
} from "@/lib/wedding-rules";
import { programmeImageLimit } from "@/lib/programme";
import {
  uploadProgrammeImage,
  type ManagementData,
  type ManageInput,
} from "@/lib/wedding.functions";

type Act = (input: ManageInput) => Promise<boolean>;

function asBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Lecture du fichier impossible."));
    reader.readAsDataURL(file);
  });
}

/** Width over height of a picture, so the plan takes its exact shape; 4:3 when it cannot be measured. */
async function pictureRatio(file: File) {
  try {
    const bitmap = await createImageBitmap(file);
    const ratio = bitmap.width / bitmap.height;
    bitmap.close();
    return Math.min(planRatioRange[1], Math.max(planRatioRange[0], ratio));
  } catch {
    return 4 / 3;
  }
}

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
  // The venue behind the tables, and the size every table is drawn at.
  const venue = readSeatingPlan(data.settings);
  const upload = useServerFn(uploadProgrammeImage);
  const picker = useRef<HTMLInputElement>(null);
  const [uploaded, setUploaded] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState("");
  // The size being tried with the slider, shown at once and saved when the slider is released.
  const [trial, setTrial] = useState<number | null>(null);
  const tableScale = trial ?? venue.tableScale;
  const pictures: Record<string, string> = { ...data.programmeImages, ...uploaded };
  const venuePlan = {
    imageUrl: venue.image ? (pictures[venue.image] ?? "") : "",
    ratio: venue.ratio,
    tableScale,
    spots: venue.spots,
  };

  async function importPlan(file: File | undefined) {
    if (!file) return;
    setProblem("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setProblem("Choisissez une image JPEG, PNG ou WebP.");
      return;
    }
    if (file.size > programmeImageLimit) {
      setProblem("Image trop volumineuse : 5 Mo maximum.");
      return;
    }
    setUploading(true);
    try {
      const ratio = await pictureRatio(file);
      const result = await upload({
        data: {
          folder: "seating",
          type: file.type as "image/jpeg" | "image/png" | "image/webp",
          base64: await asBase64(file),
        },
      });
      setUploaded((all) => ({ ...all, [result.path]: result.url }));
      await act({ kind: "seatingPlan", image: result.path, ratio });
    } catch (error) {
      setProblem(error instanceof Error && error.message ? error.message : "Import impossible.");
    } finally {
      setUploading(false);
      if (picker.current) picker.current.value = "";
    }
  }
  // The size tried stays on screen until the saved one has caught up with it, so the tables never jump back.
  if (trial !== null && trial === venue.tableScale) setTrial(null);
  const savingScale = useRef(false);
  async function saveScale() {
    if (trial === null || trial === venue.tableScale || savingScale.current) return;
    savingScale.current = true;
    try {
      if (!(await act({ kind: "seatingPlan", tableScale: trial }))) setTrial(null);
    } finally {
      savingScale.current = false;
    }
  }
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
      <PageHead
        title="Le placement"
        note={`${unseated} invité(s) sans table · le mode jour J se règle dans Réglages.`}
      >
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
      </PageHead>

      <div className="admin-panel-stack">
        <Panel title="Ajouter une table" icon={Plus}>
          <form onSubmit={add} className="flex flex-wrap items-end gap-4">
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
        </Panel>

        <div className="admin-pair">
          <Panel
            title="Plan du lieu"
            icon={MapIcon}
            note="Importez le plan du lieu avec ses salles : il s’affiche derrière les tables, pour vous comme pour les invités, et le plan de salle prend ses proportions."
          >
            <input
              ref={picker}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              aria-label="Fichier du plan du lieu"
              onChange={(e) => void importPlan(e.target.files?.[0])}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy || uploading}
                onClick={() => picker.current?.click()}
              >
                <ImagePlus />
                {uploading
                  ? "Import en cours…"
                  : venue.image
                    ? "Remplacer le plan du lieu"
                    : "Importer le plan du lieu"}
              </Button>
              {venue.image && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy || uploading}
                  onClick={() => {
                    if (window.confirm("Retirer le plan du lieu ? Les tables gardent leur place."))
                      void act({ kind: "seatingPlan", image: "" });
                  }}
                >
                  <Trash2 />
                  Retirer le plan
                </Button>
              )}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">JPEG, PNG ou WebP, 5 Mo maximum.</p>
            {problem && (
              <p role="alert" className="mt-2 text-sm text-destructive">
                {problem}
              </p>
            )}
          </Panel>
          <Panel
            title="Taille des tables"
            icon={Ruler}
            note="Toutes les tables grandissent ou rétrécissent ensemble, pour tenir dans les salles du plan. Une table de plus de quatorze places reste un peu plus large que les autres, pour que ses places ne se touchent pas."
          >
            <label className="flex items-center gap-3 text-sm">
              <input
                type="range"
                className="floor-size"
                aria-label="Taille des tables"
                min={tableScaleRange[0] * 100}
                max={tableScaleRange[1] * 100}
                step={5}
                value={Math.round(tableScale * 100)}
                disabled={busy}
                onChange={(e) => setTrial(Number(e.target.value) / 100)}
                onPointerUp={() => void saveScale()}
                onKeyUp={() => void saveScale()}
                onBlur={() => void saveScale()}
              />
              <span className="w-14 tabular-nums">{Math.round(tableScale * 100)} %</span>
            </label>
          </Panel>
        </div>

        <Panel
          title="Plan de salle"
          icon={LayoutDashboard}
          note="Faites glisser une table pour la déplacer (ou les flèches du clavier). Cliquez un point pour choisir qui s’y assoit. Cliquez le centre d’une table pour la renommer, changer son nombre de places ou la supprimer. Les boutons de zoom, ou Ctrl + molette, rapprochent une salle."
        >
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
              const before = venue.spots[table?.id ?? ""] ?? table;
              if (!table || (before?.x === x && before.y === y)) return;
              // The table keeps whole hundredths; its exact spot is saved beside the plan.
              return act({
                kind: "table",
                id: table.id,
                name: table.name,
                capacity: table.capacity,
                x: Math.round(x),
                y: Math.round(y),
                spot: { x, y },
              });
            }}
            label="Plan de salle"
            freeLabel="Place libre"
            placeLabel="place"
            plan={venuePlan}
            zoomLabels={{
              in: "Agrandir le plan",
              out: "Réduire le plan",
              fit: "Voir tout le plan",
            }}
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
        </Panel>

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

        <Panel
          title="Liste des invités"
          icon={ListChecks}
          note="Pour aller vite : choisissez ici la table de chacun, la place se règle ensuite sur le plan."
          flush
        >
          <div className="divide-y divide-border">
            {guests.map((g) => (
              <div key={g.id} className="grid items-center gap-3 py-2.5 sm:grid-cols-[1fr_240px]">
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
        </Panel>
      </div>
    </section>
  );
}
