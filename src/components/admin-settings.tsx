import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Armchair,
  Link2,
  MailOpen,
  Music,
  Plus,
  Save,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import { PageHead, Panel } from "./admin-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Choice } from "./wedding-fields";
import { SpotifyCheck } from "./admin-spotify";
import { SignInSettings } from "./admin-sign-in";
import { ServiceStatus } from "./admin-status";
import { MailIllustration, SiteDescriptionSettings, SiteIcon } from "./admin-site";
import { linkTries } from "@/lib/short-link";
import type { EnvelopeMode } from "@/lib/envelope";
import {
  instantToZonedTime,
  mealCountLimit,
  mealNameLimit,
  readSettings,
  zonedTimeToInstant,
  type WeddingDayMode,
} from "@/lib/wedding-settings";
import type { ManagementData, ManageInput } from "@/lib/wedding.functions";
import type { WeddingLocale } from "@/lib/wedding-copy";

type Act = (input: ManageInput) => Promise<boolean>;

const languages = [
  { value: "fr", label: "Français" },
  { value: "en", label: "English" },
  { value: "ar", label: "لبناني · arabe" },
];
const zones = ["Europe/Paris", "Europe/London", "Asia/Beirut"];

/**
 * The wedding details that used to be written in the code. They are private
 * settings now: guests receive them only once their invitation is verified.
 */
export function SettingsManager({
  data,
  act,
  busy,
}: {
  data: ManagementData;
  act: Act;
  busy: boolean;
}) {
  const saved = readSettings(data.settings);
  const [names, setNames] = useState(saved.coupleNames);
  const [date, setDate] = useState(saved.weddingDate);
  const [venue, setVenue] = useState(saved.weddingVenue);
  const [zone, setZone] = useState(saved.weddingTimeZone);
  const [deadline, setDeadline] = useState(saved.rsvpDeadline);
  const [cutoff, setCutoff] = useState(
    instantToZonedTime(saved.songCutoff || null, saved.weddingTimeZone).slice(0, 10),
  );
  const [meals, setMeals] = useState<string[]>(saved.mealOptions);
  const [songRequired, setSongRequired] = useState(saved.songRequired);
  const [rsvpOpen, setRsvpOpen] = useState(saved.rsvpOpen);
  const [mode, setMode] = useState<WeddingDayMode>(saved.weddingDayMode);
  const [language, setLanguage] = useState<WeddingLocale>(saved.defaultLanguage);
  const [seatingDate, setSeatingDate] = useState(saved.seatingDate);
  const missing = [
    !saved.coupleNames && "vos prénoms",
    !saved.weddingDate && "la date du mariage",
    !saved.weddingVenue && "le lieu",
    !saved.rsvpDeadline && "la date limite de réponse",
  ].filter(Boolean);

  async function submit(e: FormEvent) {
    e.preventDefault();
    await act({
      kind: "settings",
      values: {
        coupleNames: names,
        weddingDate: date,
        weddingVenue: venue,
        weddingTimeZone: zone,
        rsvpDeadline: deadline,
        // Songs close at the end of the chosen day, on the venue's clock.
        songCutoff: cutoff ? (zonedTimeToInstant(`${cutoff}T23:59`, zone) ?? "") : "",
        mealOptions: meals.map((meal) => meal.trim()).filter(Boolean),
        songRequired,
        rsvpOpen,
        weddingDayMode: mode,
        defaultLanguage: language,
        seatingDate,
      },
    });
  }

  return (
    <section className="max-w-4xl">
      <PageHead
        title="Réglages du mariage"
        note="Ces informations ne figurent ni sur la page publique ni dans le code : elles ne sont transmises qu’aux invités connectés. Seule la « Description du site », plus bas, est publique."
      />
      {!!missing.length && (
        <p role="alert" className="mb-6 border-l-2 border-destructive pl-4 text-sm">
          À compléter pour le faire-part : {missing.join(", ")}. Tant qu’un champ est vide, la ligne
          correspondante n’apparaît pas sur l’invitation.
        </p>
      )}
      <div className="mb-6">
        <ServiceStatus data={data} />
      </div>
      <form onSubmit={submit} className="admin-panel-stack">
        <Panel title="Le faire-part" icon={MailOpen}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Vos prénoms, tels qu’ils s’affichent">
              <Input value={names} onChange={(e) => setNames(e.target.value)} maxLength={120} />
            </Field>
            <Field label="Date du mariage">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Lieu, tel qu’il s’affiche">
              <Input value={venue} onChange={(e) => setVenue(e.target.value)} maxLength={300} />
            </Field>
            <Field label="Fuseau horaire du lieu">
              <Input
                list="wedding-zones"
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                required
              />
            </Field>
            <datalist id="wedding-zones">
              {zones.map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
            <Field label="Date limite de réponse">
              <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            </Field>
            <Choice
              label="Langue par défaut"
              value={language}
              onChange={(v) => setLanguage(v as WeddingLocale)}
              options={languages}
            />
            <label className="flex items-center gap-3 text-sm sm:col-span-2">
              <Checkbox checked={rsvpOpen} onCheckedChange={(v) => setRsvpOpen(v === true)} />
              Réponses ouvertes (décocher après le mariage ou pour clore les réponses)
            </label>
          </div>
        </Panel>
        <Panel title="Plats proposés aux invités" icon={UtensilsCrossed}>
          <div className="space-y-3">
            {meals.map((meal, index) => (
              <div key={index} className="flex gap-2">
                <Input
                  aria-label={`Plat ${index + 1}`}
                  placeholder={`Plat ${index + 1}`}
                  value={meal}
                  maxLength={mealNameLimit}
                  onChange={(e) =>
                    setMeals((all) => all.map((value, i) => (i === index ? e.target.value : value)))
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Retirer le plat ${index + 1}`}
                  title="Retirer ce plat"
                  onClick={() => setMeals((all) => all.filter((_, i) => i !== index))}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              disabled={meals.length >= mealCountLimit}
              onClick={() => setMeals((all) => [...all, ""])}
            >
              <Plus />
              Ajouter un plat
            </Button>
            <p className="text-xs text-muted-foreground">
              Sans plat dans cette liste, les invités écrivent leur choix librement. Dans les
              réponses, ce qui précède la première virgule sert de nom au plat.
            </p>
          </div>
        </Panel>
        <Panel title="Spotify" icon={Music}>
          <div className="max-w-md space-y-5">
            <Field label="Dernier jour pour modifier les chansons">
              <Input type="date" value={cutoff} onChange={(e) => setCutoff(e.target.value)} />
            </Field>
            <label className="flex items-center gap-3 text-sm">
              <Checkbox
                checked={songRequired}
                onCheckedChange={(v) => setSongRequired(v === true)}
              />
              Une chanson au moins est obligatoire pour qui vient
            </label>
          </div>
          <SpotifyCheck />
        </Panel>
        <Panel title="Visibilité du plan de table" icon={Armchair}>
          <div className="max-w-md space-y-5">
            <div>
              <Choice
                label="Mise en avant du plan de table"
                value={mode}
                onChange={(v) => setMode(v as WeddingDayMode)}
                options={[
                  { value: "auto", label: "Automatique, le jour du mariage" },
                  { value: "on", label: "Activée maintenant" },
                  { value: "off", label: "Désactivée" },
                ]}
              />
              <p className="mt-2 text-xs text-muted-foreground">
                Activée : le faire-part affiche un bouton « Trouver ma table » et l’espace invité
                s’ouvre sur le plan. Le plan lui-même se publie dans l’onglet Placement.
              </p>
            </div>
            <Field label="Texte affiché avant la publication du placement">
              <Input
                value={seatingDate}
                onChange={(e) => setSeatingDate(e.target.value)}
                maxLength={100}
                placeholder="Par exemple : à partir du 20 juin"
              />
            </Field>
          </div>
        </Panel>
        <Button disabled={busy}>
          <Save />
          Enregistrer les réglages
        </Button>
      </form>
      <div className="admin-panel-stack mt-10">
        <SiteDescriptionSettings data={data} />
        <SiteIcon data={data} />
        <MailIllustration data={data} />
        <EnvelopeSetting data={data} act={act} busy={busy} />
        <MessageLinks data={data} act={act} busy={busy} />
        <SignInSettings data={data} act={act} busy={busy} />
      </div>
    </section>
  );
}

const envelopeChoices: { value: EnvelopeMode; label: string; note: string }[] = [
  {
    value: "always",
    label: "À chaque ouverture du faire-part",
    note: "L’enveloppe cachetée s’affiche chaque fois que la page du faire-part est ouverte, y compris en y revenant depuis le menu.",
  },
  {
    value: "first",
    label: "Seulement la première fois",
    note: "L’enveloppe s’affiche à la première ouverture du faire-part sur chaque appareil (téléphone, ordinateur), puis plus jamais sur cet appareil.",
  },
  {
    value: "off",
    label: "Jamais",
    note: "Le faire-part s’affiche directement.",
  },
];

/**
 * When the invitation card arrives as a sealed envelope that the reader opens.
 * Applied at once, for every guest. The administrators' own preview never
 * shows the envelope.
 */
function EnvelopeSetting({ data, act, busy }: { data: ManagementData; act: Act; busy: boolean }) {
  const { envelope } = readSettings(data.settings);
  return (
    <Panel title="Animation de l’enveloppe" icon={MailOpen}>
      <div role="radiogroup" aria-label="Animation de l’enveloppe" className="grid gap-4">
        {envelopeChoices.map((choice) => (
          <label key={choice.value} className="flex items-start gap-3 text-sm">
            <input
              type="radio"
              name="envelope-animation"
              className="mt-1 size-4 accent-[var(--primary)]"
              checked={envelope === choice.value}
              disabled={busy}
              onChange={() => void act({ kind: "settings", values: { envelope: choice.value } })}
            />
            <span>
              {choice.label}
              <span className="block text-xs text-muted-foreground">{choice.note}</span>
            </span>
          </label>
        ))}
        <p className="text-xs text-muted-foreground">
          L’aperçu d’une invitation depuis l’administration ne montre jamais l’enveloppe. Pour la
          revoir sur un appareil qui l’a déjà ouverte, choisissez « À chaque ouverture ».
        </p>
      </div>
    </Panel>
  );
}

/**
 * The links of the messages: their form, and whether a message written to an
 * address or a number given for a guest opens the group's space without
 * sign-in. Applied at once. Such a link is the access of the group's head of
 * family: whoever holds the address or the number holds it, which is why it
 * can be switched off.
 */
function MessageLinks({ data, act, busy }: { data: ManagementData; act: Act; busy: boolean }) {
  const { contactLinks: direct, shortLinks: short } = readSettings(data.settings);
  const origin = typeof window === "undefined" ? "" : window.location.host;
  return (
    <Panel title="Liens des messages" icon={Link2}>
      <div className="grid gap-5">
        <label className="flex items-start gap-3 text-sm">
          <Checkbox
            className="mt-0.5"
            checked={short}
            disabled={busy}
            onCheckedChange={(v) =>
              void act({ kind: "settings", values: { shortLinks: v === true } })
            }
          />
          <span>
            Liens courts : {origin || "le site"}/invite/nom-du-groupe/xxxx
            <span className="block text-xs text-muted-foreground">
              Le lien personnel porte le nom du groupe et quatre lettres ou chiffres. Quatre
              caractères se devinent plus facilement qu’un lien long : après {linkTries.perGroup}{" "}
              codes faux en une heure pour un groupe ({linkTries.overall} pour tout le site), les
              liens courts attendent l’heure suivante et la connexion par code reste possible.
              Renommer un groupe change son lien. Décoché : les messages portent le lien long, et
              les liens courts déjà envoyés cessent de fonctionner. Les liens longs déjà envoyés
              fonctionnent dans les deux cas.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <Checkbox
            className="mt-0.5"
            checked={direct}
            disabled={busy}
            onCheckedChange={(v) =>
              void act({ kind: "settings", values: { contactLinks: v === true } })
            }
          />
          <span>
            Accès direct aussi depuis les adresses et numéros des invités
            <span className="block text-xs text-muted-foreground">
              Le lien de chaque message ouvre la page concernée, sans connexion. Vers l’adresse du
              chef de famille, c’est toujours le cas. Coché : les messages envoyés aux adresses
              e-mail et numéros WhatsApp des autres invités portent aussi ce lien d’accès au groupe
              ; une adresse ou un numéro mal saisi donnerait donc cet accès à un inconnu. Décoché :
              ces messages ouvrent la page de connexion.
            </span>
          </span>
        </label>
      </div>
    </Panel>
  );
}
