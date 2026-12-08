import { useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  CalendarDays,
  Eye,
  EyeOff,
  ImagePlus,
  MailQuestion,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import { PageHead, Panel } from "./admin-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Choice } from "./wedding-fields";
import { RichTextEditor } from "./rich-text";
import { ProgrammeTimeline } from "./programme-timeline";
import { guestText } from "@/lib/wedding-rules";
import { guestCopy } from "@/lib/guest-copy";
import {
  dateInZone,
  instantToZonedTime,
  readSettings,
  zonedTimeToInstant,
} from "@/lib/wedding-settings";
import {
  defaultProgramme,
  emptyMoment,
  formatMomentTime,
  isProgrammeFile,
  momentAddressLimit,
  momentBodyLimit,
  momentTitleLimit,
  programmeArt,
  programmeImageLimit,
  programmeLimit,
  readProgramme,
  replyLabel,
  replyNameLimit,
  sortProgramme,
  type ProgrammeMoment,
} from "@/lib/programme";
import { artUrl, programmeArtNames } from "@/lib/programme-art";
import {
  uploadProgrammeImage,
  type ManagementData,
  type ManageInput,
} from "@/lib/wedding.functions";
import type { WeddingLocale } from "@/lib/wedding-copy";

type Act = (input: ManageInput) => Promise<boolean>;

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

/**
 * The programme of the day, as guests see it on the illustrated timeline.
 * Moments are added, changed, hidden and removed here; the list is put in
 * order by date and time, and saved in one go.
 */
export function ProgrammeManager({
  data,
  act,
  busy,
}: {
  data: ManagementData;
  act: Act;
  busy: boolean;
}) {
  const settings = readSettings(data.settings);
  const saved = useMemo(() => readProgramme(data.settings), [data.settings]);
  // A reply event created before the programme existed still asks guests for an answer.
  // It joins the list as a moment of its own, hidden from the timeline, so that nothing
  // asked of guests is managed anywhere else.
  const inherited = useMemo(
    () =>
      data.events
        .filter((event) => event.published && !saved.some((m) => m.eventId === event.id))
        .map((event): ProgrammeMoment => {
          const zone = event.time_zone || settings.weddingTimeZone;
          const local = instantToZonedTime(event.starts_at, zone);
          return {
            ...emptyMoment(`e-${event.id}`),
            date: event.starts_at ? dateInZone(new Date(event.starts_at), zone) : "",
            time: local.slice(11, 16),
            title: Object.fromEntries(
              languages
                .map((l) => [l.value, guestText(event.name, l.value, "")])
                .filter(([, text]) => text),
            ),
            address: guestText(event.venue, "fr") || guestText(event.venue, "en"),
            published: false,
            rsvp: true,
            eventId: event.id,
          };
        }),
    [data.events, saved, settings.weddingTimeZone],
  );
  const [moments, setMoments] = useState<ProgrammeMoment[]>(() => [...saved, ...inherited]);
  const [selected, setSelected] = useState(
    () => sortProgramme(saved, settings.weddingDate)[0]?.id ?? "",
  );
  const [locale, setLocale] = useState<WeddingLocale>("fr");
  const [uploaded, setUploaded] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const upload = useServerFn(uploadProgrammeImage);

  const ordered = sortProgramme(moments, settings.weddingDate);
  const moment = moments.find((m) => m.id === selected);
  // Compared and sent in the stored form: empty languages dropped, texts trimmed.
  const toSave = readProgramme({ programme: ordered });
  const dirty =
    JSON.stringify(toSave) !== JSON.stringify(sortProgramme(saved, settings.weddingDate));
  const direction = locale === "ar" ? "rtl" : "ltr";
  const pictures = { ...data.programmeImages, ...uploaded };
  const pictureOf = (image: string) => pictures[image] ?? artUrl(image);
  const asked = moments.filter((m) => m.rsvp).length;
  const untitled = moments.filter(
    (m) => !guestText(m.title, "fr") && !guestText(m.title, "en"),
  ).length;

  function change(values: Partial<ProgrammeMoment>) {
    setMoments((all) => all.map((m) => (m.id === selected ? { ...m, ...values } : m)));
  }
  function add() {
    const created = emptyMoment(crypto.randomUUID());
    setMoments((all) => [...all, created]);
    setSelected(created.id);
    setLocale("fr");
  }
  function remove() {
    if (!moment) return;
    const name = guestText(moment.title, "fr") || "ce moment";
    if (!window.confirm(`Retirer « ${name} » du programme ?`)) return;
    const rest = moments.filter((m) => m.id !== moment.id);
    setMoments(rest);
    setSelected(sortProgramme(rest, settings.weddingDate)[0]?.id ?? "");
  }
  function restore() {
    setMoments(defaultProgramme);
    setSelected(defaultProgramme[0]?.id ?? "");
  }
  async function importPicture(file: File | undefined) {
    if (!file || !moment) return;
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
      const result = await upload({
        data: {
          type: file.type as "image/jpeg" | "image/png" | "image/webp",
          base64: await asBase64(file),
        },
      });
      setUploaded((all) => ({ ...all, [result.path]: result.url }));
      change({ image: result.path });
    } catch (error) {
      setProblem(error instanceof Error && error.message ? error.message : "Import impossible.");
    } finally {
      setUploading(false);
      if (picker.current) picker.current.value = "";
    }
  }

  return (
    <section className="max-w-6xl">
      <PageHead
        title="Le programme de la journée"
        note="Ces moments s’affichent sur la frise illustrée des invités, classés par date et heure. Chacun peut aussi demander une réponse de présence : c’est ici que se règle ce à quoi les invités répondent."
      />
      <Panel title="Les moments" icon={CalendarDays}>
        <div className="grid gap-10 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
          <div>
            <ul className="divide-y border-y">
              {ordered.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    className="flex min-h-14 w-full items-center gap-3 px-2 py-2 text-start text-sm hover:bg-accent aria-pressed:bg-secondary"
                    aria-pressed={m.id === selected}
                    onClick={() => setSelected(m.id)}
                  >
                    <span className="grid size-10 shrink-0 place-items-center">
                      {pictureOf(m.image) && (
                        <img
                          src={pictureOf(m.image)}
                          alt=""
                          className="max-h-10 max-w-10 object-contain"
                        />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {guestText(m.title, "fr") || guestText(m.title, "en") || "Sans titre"}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {[m.date, formatMomentTime(m.time, "fr")].filter(Boolean).join(" · ") ||
                          "Heure à préciser"}
                      </span>
                    </span>
                    {m.rsvp && (
                      <MailQuestion className="size-4 text-primary" aria-label="Réponse demandée" />
                    )}
                    {!m.published && (
                      <EyeOff className="size-4 text-muted-foreground" aria-label="Masqué" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
            {!moments.length && (
              <p className="py-4 text-sm text-muted-foreground">Le programme est vide.</p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={add}
                disabled={moments.length >= programmeLimit}
              >
                <Plus />
                Ajouter un moment
              </Button>
              {!moments.length && (
                <Button type="button" variant="ghost" onClick={restore}>
                  <RotateCcw />
                  Reprendre les cinq moments proposés
                </Button>
              )}
            </div>
          </div>

          {moment ? (
            <div className="space-y-5">
              <div className="grid gap-5 sm:grid-cols-3">
                <Field label="Date (vide : jour du mariage)">
                  <Input
                    type="date"
                    value={moment.date}
                    onChange={(e) => change({ date: e.target.value })}
                  />
                </Field>
                <Field label="Heure, à l’heure du lieu">
                  <Input
                    type="time"
                    value={moment.time}
                    onChange={(e) => change({ time: e.target.value })}
                  />
                </Field>
                <div className="grid gap-2 text-sm">
                  <span>Langue du texte</span>
                  <Choice
                    label="Langue du texte"
                    value={locale}
                    onChange={(v) => setLocale(v as WeddingLocale)}
                    options={languages}
                  />
                </div>
              </div>
              <Field label="Titre">
                <Input
                  dir={direction}
                  value={moment.title[locale] ?? ""}
                  maxLength={momentTitleLimit}
                  onChange={(e) => change({ title: { ...moment.title, [locale]: e.target.value } })}
                />
              </Field>
              <div className="grid gap-2 text-sm">
                <span>Texte</span>
                <RichTextEditor
                  key={`${moment.id}:${locale}`}
                  label="Texte du moment"
                  dir={direction}
                  limit={momentBodyLimit}
                  value={moment.body[locale] ?? ""}
                  onChange={(value) => change({ body: { ...moment.body, [locale]: value } })}
                />
                <span className="text-xs text-muted-foreground">
                  Sélectionnez des mots puis choisissez gras, italique ou souligné. La touche Entrée
                  passe à la ligne. Une langue laissée vide reprend le français.
                </span>
              </div>
              <div className="grid gap-2 text-sm">
                <span>Illustration</span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="programme-art-choice"
                    aria-pressed={moment.image === ""}
                    onClick={() => change({ image: "" })}
                  >
                    Aucune
                  </button>
                  {programmeArt.map((name) => (
                    <button
                      key={name}
                      type="button"
                      className="programme-art-choice"
                      aria-label={programmeArtNames[name]}
                      title={programmeArtNames[name]}
                      aria-pressed={moment.image === `art:${name}`}
                      onClick={() => change({ image: `art:${name}` })}
                    >
                      <img src={artUrl(`art:${name}`)} alt="" />
                    </button>
                  ))}
                  {isProgrammeFile(moment.image) && (
                    <button
                      type="button"
                      className="programme-art-choice"
                      aria-label="Image importée"
                      title="Image importée"
                      aria-pressed
                    >
                      {pictureOf(moment.image) ? (
                        <img src={pictureOf(moment.image)} alt="" />
                      ) : (
                        "Image importée"
                      )}
                    </button>
                  )}
                </div>
                <div>
                  <input
                    ref={picker}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    aria-label="Importer une image pour ce moment"
                    onChange={(e) => void importPicture(e.target.files?.[0])}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={uploading}
                    onClick={() => picker.current?.click()}
                  >
                    <ImagePlus />
                    {uploading ? "Import en cours…" : "Importer une image ou une icône"}
                  </Button>
                </div>
                <span className="text-xs text-muted-foreground">
                  JPEG, PNG ou WebP, 5 Mo maximum. Un fond transparent (PNG, WebP) donne le plus
                  beau rendu.
                </span>
                {problem && (
                  <p role="alert" className="text-sm text-destructive">
                    {problem}
                  </p>
                )}
              </div>
              <Field label="Adresse (facultative : ajoute un lien d’itinéraire)">
                <Input
                  value={moment.address}
                  maxLength={momentAddressLimit}
                  onChange={(e) => change({ address: e.target.value })}
                />
              </Field>
              <fieldset className="space-y-3 border-t pt-5">
                <legend className="sr-only">Affichage et réponse</legend>
                <label className="flex items-center gap-3 text-sm">
                  <Checkbox
                    checked={moment.published}
                    onCheckedChange={(v) => change({ published: v === true })}
                  />
                  Afficher ce moment sur la frise des invités
                </label>
                <label className="flex items-center gap-3 text-sm">
                  <Checkbox
                    checked={moment.rsvp}
                    onCheckedChange={(v) => change({ rsvp: v === true })}
                  />
                  Demander une réponse aux invités pour ce moment (« je serai là » ou « je ne
                  pourrai pas venir »)
                </label>
                {moment.rsvp && (
                  <fieldset className="ms-7 max-w-2xl">
                    <legend className="text-sm">Nom de ce choix dans la réponse des invités</legend>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                      {languages.map((language) => (
                        <label key={language.value} className="grid gap-1 text-xs">
                          <span className="text-muted-foreground">{language.label}</span>
                          <Input
                            aria-label={`Nom de ce choix · ${language.label}`}
                            dir={language.value === "ar" ? "rtl" : "ltr"}
                            value={moment.replyName[language.value as WeddingLocale] ?? ""}
                            maxLength={replyNameLimit}
                            placeholder={replyLabel(moment)[language.value as WeddingLocale] ?? ""}
                            onChange={(e) =>
                              change({
                                replyName: {
                                  ...moment.replyName,
                                  [language.value]: e.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Un nom court, par exemple « Repas » : c’est lui que l’invité coche s’il ne
                      vient qu’à une partie. Tout vide, le titre du moment est repris. Une langue
                      laissée vide affiche ce qui est écrit en gris : la traduction du nom court
                      lorsque c’est un mot courant (Église, Cocktail, Repas, Dîner, Soirée…), sinon
                      le titre du moment dans cette langue. Écrivez dans la case pour le remplacer.
                    </p>
                  </fieldset>
                )}
                {moment.rsvp && (
                  <label className="ms-7 flex items-center gap-3 text-sm">
                    <Checkbox
                      checked={moment.meal}
                      onCheckedChange={(v) => change({ meal: v === true })}
                    />
                    Avec le choix du plat et les besoins alimentaires
                  </label>
                )}
                {moment.rsvp && (
                  <label className="ms-7 flex items-center gap-3 text-sm">
                    <Checkbox
                      checked={moment.dance}
                      onCheckedChange={(v) => change({ dance: v === true })}
                    />
                    C’est la soirée dansante : « Et je promets de danser… » n’est proposé qu’aux
                    invités qui y viennent
                  </label>
                )}
                <label className="flex items-center gap-3 text-sm">
                  <Checkbox
                    checked={moment.calendar}
                    onCheckedChange={(v) => change({ calendar: v === true })}
                  />
                  Proposer « Ajouter à mon calendrier » sous ce moment
                </label>
                {moment.calendar && !moment.time && (
                  <p className="ms-7 text-xs text-destructive">
                    Indiquez une heure : sans elle, le lien calendrier ne s’affiche pas.
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  Le calendrier de l’invité reçoit le titre, l’heure et l’adresse de ce moment.{" "}
                  {moment.rsvp
                    ? "À l’enregistrement, la réponse est demandée à tous les invités. Pour en dispenser quelqu’un, décochez ce moment dans sa fiche (onglet Invités). Décocher la case plus tard masque la question sans effacer les réponses reçues."
                    : "Pour une seule réponse globale au mariage, cochez cette case sur un seul moment."}
                </p>
              </fieldset>
              <div className="flex justify-end">
                <Button type="button" variant="ghost" onClick={remove}>
                  <Trash2 />
                  Supprimer ce moment
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Choisissez un moment dans la liste, ou ajoutez-en un.
            </p>
          )}
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-4 border-t pt-6">
          <Button
            type="button"
            disabled={busy || uploading || !dirty || untitled > 0}
            title={dirty ? undefined : "Aucune modification à enregistrer"}
            onClick={() => void act({ kind: "programme", moments: toSave })}
          >
            <Save />
            Enregistrer le programme
          </Button>
          <p role="status" className="text-sm text-muted-foreground">
            {untitled > 0
              ? "Chaque moment doit avoir un titre en français ou en anglais."
              : !asked
                ? "Aucun moment ne demande de réponse : les invités ne voient ni les boutons de présence ni le choix du plat."
                : dirty
                  ? "Modifications non enregistrées : les invités voient encore l’ancienne version."
                  : "Le programme affiché aux invités est à jour."}
          </p>
        </div>
      </Panel>
      <Panel
        title="Aperçu"
        icon={Eye}
        note="L’aperçu suit la langue choisie pour le texte et montre les modifications en cours."
      >
        <div
          className="programme-preview"
          dir={direction}
          lang={locale === "ar-Latn" ? "ar" : locale}
        >
          {ordered.some((m) => m.published) ? (
            <ProgrammeTimeline
              moments={ordered
                .filter((m) => m.published)
                .map((m) => {
                  const day = m.date || settings.weddingDate;
                  return {
                    ...m,
                    date: day,
                    imageUrl: pictures[m.image] ?? "",
                    calendarStart:
                      m.calendar && day && m.time
                        ? (zonedTimeToInstant(`${day}T${m.time}`, settings.weddingTimeZone) ?? "")
                        : "",
                  };
                })}
              locale={locale}
              fallback={settings.defaultLanguage}
              heading={guestCopy[locale].itinerary}
              directions={guestCopy[locale].directions}
              calendar={guestCopy[locale].calendar}
              headingLevel="h3"
            />
          ) : (
            <p className="text-sm text-muted-foreground">Aucun moment affiché aux invités.</p>
          )}
        </div>
      </Panel>
    </section>
  );
}
