import { useMemo, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlignLeft,
  BedDouble,
  Car,
  Eye,
  ImagePlus,
  MapPin,
  Plus,
  RotateCcw,
  Save,
  Shirt,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { PageHead, Panel } from "./admin-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Choice } from "./wedding-fields";
import { RichTextEditor } from "./rich-text";
import {
  DressCodeSection,
  StandingBadge,
  TravelSection,
  dressImageUrl,
  standingLabel,
} from "./guest-pages";
import { guestText } from "@/lib/wedding-rules";
import { guestCopy } from "@/lib/guest-copy";
import { writeRich } from "@/lib/rich-text";
import { readSettings } from "@/lib/wedding-settings";
import { programmeImageLimit } from "@/lib/programme";
import { artUrl } from "@/lib/programme-art";
import {
  dressImageLimit,
  computedDrive,
  driveDestination,
  driveMinutesLimit,
  drivesCredited,
  driveKey,
  driveText,
  pageTextLimit,
  placeLimit,
  readDressCode,
  readDrives,
  readTravel,
  shortTextLimit,
  stayDrive,
  standings,
  stayLimit,
  travelTemplate,
  validWebsite,
  type DressCode,
  type Place,
  type Stay,
  type Travel,
} from "@/lib/site-pages";
import {
  computeTravelDrives,
  uploadProgrammeImage,
  type ManagementData,
  type ManageInput,
} from "@/lib/wedding.functions";
import type { WeddingLocale } from "@/lib/wedding-copy";

type Act = (input: ManageInput) => Promise<boolean>;
type Props = { data: ManagementData; act: Act; busy: boolean };

const languages = [
  { value: "fr", label: "Français" },
  { value: "en", label: "English" },
  { value: "ar", label: "لبناني · arabe" },
  { value: "ar-Latn", label: "Lebanese · latin" },
];

function asBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/** Imports pictures into one folder of the private storage, and remembers their links. */
function usePictures(folder: "travel" | "dresscode", known: Record<string, string>) {
  const upload = useServerFn(uploadProgrammeImage);
  const [added, setAdded] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function importPicture(file: File | undefined) {
    if (!file) return "";
    setProblem("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setProblem("Choisissez une image JPEG, PNG ou WebP.");
      return "";
    }
    if (file.size > programmeImageLimit) {
      setProblem("Image trop volumineuse : 5 Mo maximum.");
      return "";
    }
    setBusy(true);
    try {
      const result = await upload({
        data: {
          folder,
          type: file.type as "image/jpeg" | "image/png" | "image/webp",
          base64: await asBase64(file),
        },
      });
      setAdded((all) => ({ ...all, [result.path]: result.url }));
      return result.path;
    } catch (error) {
      setProblem(error instanceof Error && error.message ? error.message : "Import impossible.");
      return "";
    } finally {
      setBusy(false);
    }
  }
  return { urls: { ...known, ...added }, importPicture, busy, problem };
}

/** A photo field: the picture when there is one, and the buttons to import or remove it. */
function PhotoField({
  label,
  url,
  busy,
  onImport,
  onRemove,
}: {
  label: string;
  url: string;
  busy: boolean;
  onImport: (file: File | undefined) => void;
  onRemove: () => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div className="grid gap-2 text-sm">
      <span>{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        {url && <img src={url} alt="" className="h-20 w-28 rounded border object-cover" />}
        <input
          ref={picker}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          aria-label={label}
          onChange={(e) => {
            onImport(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => picker.current?.click()}
        >
          <ImagePlus />
          {busy ? "Import en cours…" : url ? "Remplacer la photo" : "Importer une photo"}
        </Button>
        {url && (
          <Button type="button" variant="ghost" onClick={onRemove}>
            <X />
            Retirer
          </Button>
        )}
      </div>
    </div>
  );
}

/** A list on the left to choose from, the chosen entry's form on the right. */
function ListAndForm<T extends { id: string }>({
  title,
  items,
  selected,
  onSelect,
  label,
  detail,
  onAdd,
  addLabel,
  full,
  icon,
  children,
}: {
  title: string;
  icon: LucideIcon;
  items: T[];
  selected: string;
  onSelect: (id: string) => void;
  label: (item: T) => string;
  detail: (item: T) => ReactNode;
  onAdd: () => void;
  addLabel: string;
  full: boolean;
  children: ReactNode;
}) {
  return (
    <Panel title={title} icon={icon}>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
        <div>
          <ul className="divide-y border-y">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="flex min-h-12 w-full items-center justify-between gap-3 px-2 py-2 text-start text-sm hover:bg-accent aria-pressed:bg-secondary"
                  aria-pressed={item.id === selected}
                  onClick={() => onSelect(item.id)}
                >
                  <span className="truncate font-medium">{label(item) || "Sans nom"}</span>
                  {detail(item)}
                </button>
              </li>
            ))}
          </ul>
          {!items.length && (
            <p className="py-3 text-sm text-muted-foreground">Rien pour l’instant.</p>
          )}
          <Button type="button" variant="outline" className="mt-4" onClick={onAdd} disabled={full}>
            <Plus />
            {addLabel}
          </Button>
        </div>
        <div>{children}</div>
      </div>
    </Panel>
  );
}

/**
 * "Travel and stay": the places of the day (church, château…) and the lodgings
 * nearby. Every field is optional; guests only see what is filled in.
 */
export function TravelManager({ data, act, busy }: Props) {
  const settings = readSettings(data.settings);
  const saved = useMemo(() => readTravel(data.settings), [data.settings]);
  const neverSaved = !Reflect.has(Object(data.settings), "travel");
  // The free text written earlier in the Content tab becomes this page's introduction,
  // so that there is a single place to edit it.
  const legacy = data.sections.find((s) => s.slug === "travel");
  const carried = neverSaved && languages.some((l) => guestText(legacy?.body, l.value, ""));
  const [travel, setTravel] = useState<Travel>(() => {
    if (!neverSaved) return saved;
    const example = travelTemplate();
    const intro = { ...example.intro };
    for (const { value } of languages) {
      const locale = value as WeddingLocale;
      const old = guestText(legacy?.body, locale, "");
      if (!old) continue;
      const kept = writeRich([{ text: old, bold: false, italic: false, underline: false }]);
      intro[locale] = intro[locale] ? `${intro[locale]}\n\n${kept}` : kept;
    }
    return { ...example, intro };
  });
  const [locale, setLocale] = useState<WeddingLocale>("fr");
  const [placeId, setPlaceId] = useState(() => travel.places[0]?.id ?? "");
  const [stayId, setStayId] = useState(() => travel.stays[0]?.id ?? "");
  const pictures = usePictures("travel", data.programmeImages);
  const direction = locale === "ar" ? "rtl" : "ltr";
  const place = travel.places.find((p) => p.id === placeId);
  const stay = travel.stays.find((s) => s.id === stayId);
  // Compared and sent in the stored form: empty languages dropped, texts trimmed.
  const toSave = readTravel({ travel });
  const dirty = JSON.stringify(toSave) !== JSON.stringify(saved);
  const unnamed =
    travel.stays.some((s) => !s.name.trim()) ||
    travel.places.some((p) => !guestText(p.name, "fr") && !guestText(p.name, "en"));
  const badSite = travel.stays.some((s) => !validWebsite(s.website.trim()));
  // The drives: worked out by the server from what is saved, never typed here.
  const compute = useServerFn(computeTravelDrives);
  const cache = useQueryClient();
  const drives = useMemo(() => readDrives(data.settings), [data.settings]);
  const arrival = driveDestination(toSave);
  const savedArrival = driveDestination(saved);
  const [routing, setRouting] = useState("");
  const [routeNote, setRouteNote] = useState("");
  /** Asks the server for the missing drives, a few addresses at a time, until none is left. */
  async function route(again = false) {
    setRouteNote("");
    try {
      let found = 0;
      const unknown = new Set<string>();
      // Each call looks up a handful of addresses, a second apart; a dozen calls cover a full page.
      for (let turn = 0; turn < 12; turn++) {
        setRouting(
          `Calcul des trajets en voiture… ${found ? `${found} trouvé(s). ` : ""}Gardez cette page ouverte.`,
        );
        const report = await compute({
          data: { origin: window.location.origin, ...(again && turn === 0 ? { again } : {}) },
        });
        found += report.done;
        report.unknown.forEach((address) => unknown.add(address));
        if (report.problem) {
          setRouteNote(
            `Le calcul s’est arrêté (${report.problem}). Les trajets déjà trouvés sont gardés ; « Recalculer les trajets » reprend où il s’est arrêté.`,
          );
          break;
        }
        if (!report.remaining) {
          setRouteNote(
            unknown.size
              ? `Trajets calculés. Adresse(s) introuvable(s) : ${[...unknown].join(" · ")}. Précisez le numéro, la rue, le code postal et la ville.`
              : found
                ? `${found} trajet(s) calculé(s).`
                : "",
          );
          break;
        }
      }
    } catch (error) {
      setRouteNote(
        error instanceof Error && error.message
          ? error.message
          : "Le calcul des trajets n’a pas abouti.",
      );
    } finally {
      setRouting("");
      await cache.invalidateQueries({ queryKey: ["wedding-management"] });
    }
  }
  async function saveAndRoute() {
    if (!(await act({ kind: "travel", ...toSave }))) return;
    // Right after the save, with the addresses just written: only what changed is asked for.
    if (toSave.driveAuto && arrival && toSave.stays.some((s) => s.address && !s.driveMinutes))
      await route();
  }

  const changePlace = (values: Partial<Place>) =>
    setTravel((t) => ({
      ...t,
      places: t.places.map((p) => (p.id === placeId ? { ...p, ...values } : p)),
    }));
  const changeStay = (values: Partial<Stay>) =>
    setTravel((t) => ({
      ...t,
      stays: t.stays.map((s) => (s.id === stayId ? { ...s, ...values } : s)),
    }));
  function addPlace() {
    const id = crypto.randomUUID();
    setTravel((t) => ({
      ...t,
      places: [
        ...t.places,
        { id, label: {}, name: {}, address: "", schedule: {}, parking: {}, notes: {}, image: "" },
      ],
    }));
    setPlaceId(id);
  }
  function addStay() {
    const id = crypto.randomUUID();
    setTravel((t) => ({
      ...t,
      stays: [
        ...t.stays,
        {
          id,
          name: "",
          image: "",
          website: "",
          address: "",
          standing: "",
          price: "",
          rooms: "",
          notes: {},
          driveMinutes: 0,
        },
      ],
    }));
    setStayId(id);
  }
  function removePlace() {
    if (!place || !window.confirm(`Retirer « ${guestText(place.name, "fr") || "ce lieu"} » ?`))
      return;
    const rest = travel.places.filter((p) => p.id !== place.id);
    setTravel((t) => ({ ...t, places: rest }));
    setPlaceId(rest[0]?.id ?? "");
  }
  function removeStay() {
    if (!stay || !window.confirm(`Retirer « ${stay.name || "cet hébergement"} » ?`)) return;
    const rest = travel.stays.filter((s) => s.id !== stay.id);
    setTravel((t) => ({ ...t, stays: rest }));
    setStayId(rest[0]?.id ?? "");
  }

  return (
    <section className="max-w-6xl">
      <PageHead
        title="Venir et séjourner"
        note="Les lieux de la journée et les hébergements conseillés. Chaque champ est facultatif : ce qui reste vide n’apparaît pas chez les invités."
      >
        <div className="w-52">
          <Choice
            label="Langue des textes"
            value={locale}
            onChange={(v) => setLocale(v as WeddingLocale)}
            options={languages}
          />
        </div>
      </PageHead>
      {neverSaved && (
        <p className="mb-6 max-w-3xl border-l-2 border-stationery-gold pl-4 text-sm">
          Cette page n’a pas encore été enregistrée. Elle est pré-remplie avec des{" "}
          <strong>exemples inventés</strong> (lieux, hôtels, prix, sites web) pour partir d’une base
          : remplacez-les par vos informations
          {carried ? ". Votre ancien texte libre est repris à la fin de l’introduction" : ""}. Les
          invités ne voient rien de ces exemples tant que vous n’avez pas cliqué « Enregistrer la
          page ».
        </p>
      )}
      <div className="admin-panel-stack">
        <Panel title="Introduction" icon={AlignLeft}>
          <div className="grid gap-2 text-sm">
            <RichTextEditor
              key={`intro:${locale}`}
              label="Introduction"
              dir={direction}
              limit={pageTextLimit}
              value={travel.intro[locale] ?? ""}
              onChange={(value) =>
                setTravel((t) => ({ ...t, intro: { ...t.intro, [locale]: value } }))
              }
            />
          </div>
        </Panel>

        <ListAndForm
          title="Les lieux"
          icon={MapPin}
          items={travel.places}
          selected={placeId}
          onSelect={setPlaceId}
          label={(p) => guestText(p.name, "fr") || guestText(p.name, "en")}
          detail={() => null}
          onAdd={addPlace}
          addLabel="Ajouter un lieu"
          full={travel.places.length >= placeLimit}
        >
          {place ? (
            <div className="space-y-5">
              <Field label="Intitulé au-dessus du nom (facultatif)">
                <Input
                  dir={direction}
                  maxLength={shortTextLimit}
                  placeholder="Cérémonie, Réception…"
                  value={place.label[locale] ?? ""}
                  onChange={(e) =>
                    changePlace({ label: { ...place.label, [locale]: e.target.value } })
                  }
                />
              </Field>
              <Field label="Nom du lieu">
                <Input
                  dir={direction}
                  maxLength={shortTextLimit}
                  value={place.name[locale] ?? ""}
                  onChange={(e) =>
                    changePlace({ name: { ...place.name, [locale]: e.target.value } })
                  }
                />
              </Field>
              <Field label="Adresse (ajoute un lien d’itinéraire)">
                <Input
                  maxLength={shortTextLimit}
                  value={place.address}
                  onChange={(e) => changePlace({ address: e.target.value })}
                />
              </Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Horaires">
                  <Input
                    dir={direction}
                    maxLength={shortTextLimit}
                    placeholder="Cérémonie à 16h30, portes ouvertes à 16h"
                    value={place.schedule[locale] ?? ""}
                    onChange={(e) =>
                      changePlace({ schedule: { ...place.schedule, [locale]: e.target.value } })
                    }
                  />
                </Field>
                <Field label="Parking">
                  <Input
                    dir={direction}
                    maxLength={shortTextLimit}
                    placeholder="Parking gratuit de 80 places devant l’entrée"
                    value={place.parking[locale] ?? ""}
                    onChange={(e) =>
                      changePlace({ parking: { ...place.parking, [locale]: e.target.value } })
                    }
                  />
                </Field>
              </div>
              <div className="grid gap-2 text-sm">
                <span>Texte libre</span>
                <RichTextEditor
                  key={`place:${place.id}:${locale}`}
                  label="Texte libre du lieu"
                  dir={direction}
                  limit={pageTextLimit}
                  value={place.notes[locale] ?? ""}
                  onChange={(value) => changePlace({ notes: { ...place.notes, [locale]: value } })}
                />
              </div>
              <PhotoField
                label="Photo du lieu"
                url={pictures.urls[place.image] ?? artUrl(place.image)}
                busy={pictures.busy}
                onImport={async (file) => {
                  const path = await pictures.importPicture(file);
                  if (path) changePlace({ image: path });
                }}
                onRemove={() => changePlace({ image: "" })}
              />
              <div className="flex justify-end">
                <Button type="button" variant="ghost" onClick={removePlace}>
                  <Trash2 />
                  Supprimer ce lieu
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Choisissez un lieu, ou ajoutez-en un.</p>
          )}
        </ListAndForm>

        <ListAndForm
          title="Les hébergements"
          icon={BedDouble}
          items={travel.stays}
          selected={stayId}
          onSelect={setStayId}
          label={(s) => s.name}
          detail={(s) => (s.standing ? <StandingBadge standing={s.standing} /> : null)}
          onAdd={addStay}
          addLabel="Ajouter un hébergement"
          full={travel.stays.length >= stayLimit}
        >
          {stay ? (
            <div className="space-y-5">
              <Field label="Nom de l’hébergement">
                <Input
                  maxLength={shortTextLimit}
                  value={stay.name}
                  onChange={(e) => changeStay({ name: e.target.value })}
                />
              </Field>
              <div className="grid gap-2 text-sm">
                <span>Standing</span>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Standing">
                  <button
                    type="button"
                    className="standing-choice"
                    aria-pressed={stay.standing === ""}
                    onClick={() => changeStay({ standing: "" })}
                  >
                    Non précisé
                  </button>
                  {standings.map((level) => (
                    <button
                      key={level}
                      type="button"
                      className="standing-choice"
                      data-standing={level}
                      aria-pressed={stay.standing === level}
                      onClick={() => changeStay({ standing: level })}
                    >
                      {standingLabel(level)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Prix indicatif de la nuit">
                  <Input
                    maxLength={60}
                    placeholder="120 €"
                    value={stay.price}
                    onChange={(e) => changeStay({ price: e.target.value })}
                  />
                </Field>
                <Field label="Nombre d’hébergements disponibles">
                  <Input
                    maxLength={60}
                    placeholder="12"
                    value={stay.rooms}
                    onChange={(e) => changeStay({ rooms: e.target.value })}
                  />
                </Field>
              </div>
              <Field label="Site web">
                <Input
                  type="url"
                  maxLength={300}
                  placeholder="https://"
                  aria-invalid={!validWebsite(stay.website.trim())}
                  value={stay.website}
                  onChange={(e) => changeStay({ website: e.target.value })}
                />
              </Field>
              <Field label="Adresse (ajoute un lien d’itinéraire)">
                <Input
                  maxLength={shortTextLimit}
                  value={stay.address}
                  onChange={(e) => changeStay({ address: e.target.value })}
                />
              </Field>
              <div className="grid gap-2">
                <Field label="Trajet en voiture jusqu’au lieu d’arrivée, en minutes (facultatif)">
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={driveMinutesLimit}
                    step={1}
                    className="max-w-40"
                    placeholder={
                      computedDrive(stay, arrival, drives)
                        ? String(computedDrive(stay, arrival, drives))
                        : ""
                    }
                    value={stay.driveMinutes || ""}
                    onChange={(e) => {
                      const minutes = Math.round(Number(e.target.value));
                      changeStay({
                        driveMinutes:
                          Number.isFinite(minutes) && minutes > 0
                            ? Math.min(minutes, driveMinutesLimit)
                            : 0,
                      });
                    }}
                  />
                </Field>
                <p className="text-xs text-muted-foreground">
                  Ce que vous écrivez ici s’affiche tel quel et n’est jamais recalculé. Laissé vide,
                  le trajet vient du calcul automatique s’il est activé plus bas.
                </p>
              </div>
              <div className="grid gap-2 text-sm">
                <span>Texte libre</span>
                <RichTextEditor
                  key={`stay:${stay.id}:${locale}`}
                  label="Texte libre de l’hébergement"
                  dir={direction}
                  limit={pageTextLimit}
                  value={stay.notes[locale] ?? ""}
                  onChange={(value) => changeStay({ notes: { ...stay.notes, [locale]: value } })}
                />
              </div>
              <PhotoField
                label="Photo de l’hébergement"
                url={pictures.urls[stay.image] ?? artUrl(stay.image)}
                busy={pictures.busy}
                onImport={async (file) => {
                  const path = await pictures.importPicture(file);
                  if (path) changeStay({ image: path });
                }}
                onRemove={() => changeStay({ image: "" })}
              />
              <div className="flex justify-end">
                <Button type="button" variant="ghost" onClick={removeStay}>
                  <Trash2 />
                  Supprimer cet hébergement
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Choisissez un hébergement, ou ajoutez-en un.
            </p>
          )}
        </ListAndForm>
        <Panel
          title="Trajet en voiture"
          icon={Car}
          note="Le tableau des hébergements indique la durée du trajet en voiture jusqu’au lieu choisi ici : celle que vous avez écrite pour un hébergement, sinon celle du calcul automatique."
        >
          <div className="grid max-w-3xl gap-5 sm:grid-cols-2">
            <Field label="Lieu d’arrivée des trajets">
              <Choice
                label="Lieu d’arrivée des trajets"
                placeholder="Aucun lieu n’a d’adresse"
                value={arrival?.id ?? ""}
                onChange={(id) => setTravel((t) => ({ ...t, driveTo: id }))}
                options={travel.places
                  .filter((p) => p.address.trim())
                  .map((p) => ({
                    value: p.id,
                    label: guestText(p.name, "fr") || guestText(p.name, "en") || "Sans nom",
                  }))}
              />
            </Field>
            <Field label="Intitulé de la colonne (facultatif)">
              <Input
                dir={direction}
                maxLength={shortTextLimit}
                placeholder={guestCopy[locale].stayDrive}
                value={travel.driveLabel[locale] ?? ""}
                onChange={(e) =>
                  setTravel((t) => ({
                    ...t,
                    driveLabel: { ...t.driveLabel, [locale]: e.target.value },
                  }))
                }
              />
            </Field>
          </div>
          <div className="mb-5 mt-6 grid max-w-3xl gap-3 border-t pt-5 text-sm">
            <label className="flex items-start gap-3">
              <Checkbox
                className="mt-0.5"
                checked={travel.driveAuto}
                onCheckedChange={(checked) =>
                  setTravel((t) => ({ ...t, driveAuto: checked === true }))
                }
              />
              <span>
                Calculer automatiquement les trajets à partir des adresses, avec les services
                publics d’OpenStreetMap
              </span>
            </label>
            <p className="text-muted-foreground">
              En cochant cette case, vous choisissez d’utiliser deux services gratuits, tenus par
              des bénévoles, et vous vous engagez à respecter leurs règles :{" "}
              <a
                className="underline underline-offset-4"
                href="https://operations.osmfoundation.org/policies/nominatim/"
                target="_blank"
                rel="noopener noreferrer"
              >
                Nominatim
              </a>{" "}
              situe chaque adresse et{" "}
              <a
                className="underline underline-offset-4"
                href="https://routing.openstreetmap.de/about.html"
                target="_blank"
                rel="noopener noreferrer"
              >
                OSRM
              </a>{" "}
              calcule la durée du trajet. Le site s’y tient ainsi : une demande par seconde au plus,
              seulement à l’enregistrement de cette page ; le site se nomme à chaque demande ; une
              adresse déjà située n’est jamais redemandée ; la source est citée sous le tableau.
              Aucun des deux ne garantit sa disponibilité, et chacun peut retirer l’accès. Décochez
              la case pour tout arrêter : plus aucune demande ne part, et les durées écrites à la
              main restent. Ce sont des estimations, sans circulation.
            </p>
          </div>
          <ul className="admin-rows mt-5 border-t">
            {saved.stays.map((s) => {
              const minutes = stayDrive(s, savedArrival, drives);
              const tried =
                !!savedArrival &&
                drives.stays[s.id]?.key === driveKey(s.address, savedArrival.address);
              return (
                <li key={s.id}>
                  <div className="admin-row-text">
                    <p className="admin-row-name">{s.name}</p>
                    <p className="admin-row-detail">{s.address || "Sans adresse"}</p>
                  </div>
                  <span className="text-sm">
                    {minutes
                      ? `${driveText(minutes, "fr")}${s.driveMinutes ? " (écrit à la main)" : ""}`
                      : !s.address || !savedArrival
                        ? "—"
                        : tried
                          ? "Adresse introuvable ou sans route"
                          : saved.driveAuto
                            ? "À calculer"
                            : "Calcul désactivé"}
                  </span>
                </li>
              );
            })}
          </ul>
          {!saved.stays.length && (
            <p className="admin-empty">Aucun hébergement enregistré pour l’instant.</p>
          )}
          <Button
            type="button"
            variant="outline"
            className="mt-4"
            disabled={busy || !!routing || dirty || !savedArrival || !saved.driveAuto}
            onClick={() => void route(true)}
          >
            <RotateCcw />
            Recalculer les trajets
          </Button>
          {routeNote && (
            <p role="status" className="mt-4 border-l-2 border-stationery-gold pl-4 text-sm">
              {routeNote}
            </p>
          )}
        </Panel>
      </div>
      {pictures.problem && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {pictures.problem}
        </p>
      )}
      <div className="my-7 flex flex-wrap items-center gap-4">
        <Button
          type="button"
          disabled={busy || pictures.busy || !dirty || unnamed || badSite}
          onClick={() => void saveAndRoute()}
        >
          <Save />
          Enregistrer la page
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {routing
            ? routing
            : unnamed
              ? "Chaque lieu et chaque hébergement doit avoir un nom (en français ou en anglais pour un lieu)."
              : badSite
                ? "Un site web doit commencer par https:// ou http://."
                : dirty
                  ? "Modifications non enregistrées : les invités ne les voient pas encore."
                  : "La page affichée aux invités est à jour."}
        </p>
      </div>

      <Panel title="Aperçu" icon={Eye}>
        <div
          className="programme-preview"
          dir={direction}
          lang={locale === "ar-Latn" ? "ar" : locale}
        >
          <TravelSection
            travel={{
              saved: true,
              intro: toSave.intro,
              places: toSave.places.map((p) => ({ ...p, imageUrl: pictures.urls[p.image] ?? "" })),
              stays: toSave.stays.map((s) => ({
                ...s,
                imageUrl: pictures.urls[s.image] ?? "",
                drive: stayDrive(s, arrival, drives),
              })),
              driveTo: arrival?.id ?? "",
              driveLabel: toSave.driveLabel,
              driveCredit: drivesCredited(toSave, drives),
            }}
            legacy=""
            locale={locale}
            fallback={settings.defaultLanguage}
          />
        </div>
      </Panel>
    </section>
  );
}

/** The dress code page: its text in each language, and the illustrations under it. */
export function DressCodeManager({ data, act, busy }: Props) {
  const settings = readSettings(data.settings);
  const saved = useMemo(() => readDressCode(data.settings), [data.settings]);
  const [page, setPage] = useState<DressCode>(saved);
  const [locale, setLocale] = useState<WeddingLocale>("fr");
  const pictures = usePictures("dresscode", data.programmeImages);
  const picker = useRef<HTMLInputElement>(null);
  const direction = locale === "ar" ? "rtl" : "ltr";
  const toSave = readDressCode({ dress_code: page });
  const dirty = JSON.stringify(toSave) !== JSON.stringify(saved);
  const shown = toSave.images.map((image) => ({ image, url: pictures.urls[image] ?? "" }));

  return (
    <section className="max-w-5xl">
      <PageHead
        title="Dress code"
        note="Une accroche sous le titre, un bandeau pour ce qui vaut pour toutes les tenues, puis une carte « Pour elles » et une carte « Pour eux » à côté des illustrations."
      >
        <div className="w-52">
          <Choice
            label="Langue du texte"
            value={locale}
            onChange={(v) => setLocale(v as WeddingLocale)}
            options={languages}
          />
        </div>
      </PageHead>
      <Panel
        title="Texte et illustrations"
        icon={Shirt}
        note="Chaque champ est facultatif : ce qui reste vide n’apparaît pas. Une langue laissée vide reprend le français."
      >
        <div className="grid gap-5">
          <Field label="Accroche, sous le titre">
            <Input
              dir={direction}
              maxLength={shortTextLimit}
              placeholder="Tenue de soirée, couleur bienvenue !"
              value={page.tagline[locale] ?? ""}
              onChange={(e) =>
                setPage((p) => ({ ...p, tagline: { ...p.tagline, [locale]: e.target.value } }))
              }
            />
          </Field>
          <Field label="Bandeau, pour toutes les tenues">
            <Input
              dir={direction}
              maxLength={shortTextLimit}
              placeholder="Pour toutes les tenues : merci de laisser les motifs fleuris de côté."
              value={page.note[locale] ?? ""}
              onChange={(e) =>
                setPage((p) => ({ ...p, note: { ...p.note, [locale]: e.target.value } }))
              }
            />
          </Field>
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="grid content-start gap-2 text-sm">
              <span>Pour elles</span>
              <RichTextEditor
                key={`her:${locale}`}
                label="Pour elles"
                dir={direction}
                limit={pageTextLimit}
                value={page.her[locale] ?? ""}
                onChange={(value) => setPage((p) => ({ ...p, her: { ...p.her, [locale]: value } }))}
              />
            </div>
            <div className="grid content-start gap-2 text-sm">
              <span>Pour eux</span>
              <RichTextEditor
                key={`him:${locale}`}
                label="Pour eux"
                dir={direction}
                limit={pageTextLimit}
                value={page.him[locale] ?? ""}
                onChange={(value) => setPage((p) => ({ ...p, him: { ...p.him, [locale]: value } }))}
              />
            </div>
          </div>
          <div className="grid gap-2 text-sm">
            <span>Texte libre, sous les deux cartes (facultatif)</span>
            <RichTextEditor
              key={`body:${locale}`}
              label="Texte du dress code"
              dir={direction}
              limit={pageTextLimit}
              value={page.body[locale] ?? ""}
              onChange={(value) => setPage((p) => ({ ...p, body: { ...p.body, [locale]: value } }))}
            />
          </div>
        </div>

        <div className="mt-8 grid gap-3 text-sm">
          <span>Illustrations</span>
          <ul className="flex flex-wrap gap-3">
            {shown.map((image) => (
              <li key={image.image} className="relative">
                <img
                  src={dressImageUrl(image)}
                  alt=""
                  className="h-28 w-48 rounded border bg-[var(--invitation-paper)] object-contain"
                />
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  className="absolute end-1 top-1 size-8"
                  aria-label="Retirer cette illustration"
                  onClick={() =>
                    setPage((p) => ({ ...p, images: p.images.filter((x) => x !== image.image) }))
                  }
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
          {!shown.length && <p className="text-muted-foreground">Aucune illustration.</p>}
          <div className="flex flex-wrap gap-3">
            <input
              ref={picker}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              aria-label="Importer une illustration"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                const path = await pictures.importPicture(file);
                if (path) setPage((p) => ({ ...p, images: [...p.images, path] }));
              }}
            />
            <Button
              type="button"
              variant="outline"
              disabled={pictures.busy || page.images.length >= dressImageLimit}
              onClick={() => picker.current?.click()}
            >
              <ImagePlus />
              {pictures.busy ? "Import en cours…" : "Importer une illustration"}
            </Button>
            {!page.images.includes("art:dresscode") && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => setPage((p) => ({ ...p, images: ["art:dresscode", ...p.images] }))}
              >
                <RotateCcw />
                Remettre l’illustration d’origine
              </Button>
            )}
          </div>
          {pictures.problem && (
            <p role="alert" className="text-destructive">
              {pictures.problem}
            </p>
          )}
        </div>

        <label className="mt-8 flex items-center gap-3 text-sm">
          <Checkbox
            checked={page.published}
            onCheckedChange={(v) => setPage((p) => ({ ...p, published: v === true }))}
          />
          Afficher la page « Dress code » aux invités
        </label>
      </Panel>

      <div className="my-7 flex flex-wrap items-center gap-4">
        <Button
          type="button"
          disabled={busy || pictures.busy || !dirty}
          onClick={() => void act({ kind: "dressCode", ...toSave })}
        >
          <Save />
          Enregistrer la page
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {dirty
            ? "Modifications non enregistrées : les invités ne les voient pas encore."
            : "La page affichée aux invités est à jour."}
        </p>
      </div>

      <Panel title="Aperçu" icon={Eye}>
        <div
          className="programme-preview"
          dir={direction}
          lang={locale === "ar-Latn" ? "ar" : locale}
        >
          <DressCodeSection
            dressCode={{ ...toSave, images: shown }}
            locale={locale}
            fallback={settings.defaultLanguage}
            headingLevel="h3"
          />
        </div>
      </Panel>
    </section>
  );
}
