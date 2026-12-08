import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Choice } from "./wedding-fields";
import { SpotifyCheck } from "./admin-spotify";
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
  { value: "ar-Latn", label: "Lebanese · latin" },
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
    <section className="max-w-3xl">
      <h2 className="font-display text-3xl">Réglages du mariage</h2>
      <p className="mt-3 text-sm text-muted-foreground">
        Ces informations ne figurent ni sur la page publique ni dans le code : elles ne sont
        transmises qu’aux invités connectés.
      </p>
      {!!missing.length && (
        <p role="alert" className="mt-5 border-l-2 border-destructive pl-4 text-sm">
          À compléter pour le faire-part : {missing.join(", ")}. Tant qu’un champ est vide, la ligne
          correspondante n’apparaît pas sur l’invitation.
        </p>
      )}
      <form onSubmit={submit} className="mt-8 space-y-10">
        <fieldset className="grid gap-5 sm:grid-cols-2">
          <legend className="mb-5 font-display text-2xl">Le faire-part</legend>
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
        </fieldset>
        <fieldset>
          <legend className="mb-5 font-display text-2xl">Plats proposés aux invités</legend>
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
              Sans plat dans cette liste, les invités écrivent leur choix librement.
            </p>
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-5 font-display text-2xl">Spotify</legend>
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
        </fieldset>
        <fieldset>
          <legend className="mb-5 font-display text-2xl">Visibilité du plan de table</legend>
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
        </fieldset>
        <Button disabled={busy}>
          <Save />
          Enregistrer les réglages
        </Button>
      </form>
      <MessageLinks data={data} act={act} busy={busy} />
      <AdminSignIn data={data} act={act} busy={busy} />
    </section>
  );
}

/**
 * Whether a message written to an address or a number a group gave for one of
 * its members opens the group's space without sign-in. Applied at once. Such a
 * link is the access of the group's first recipient: whoever holds the address
 * or the number holds it, which is why it can be switched off.
 */
function MessageLinks({ data, act, busy }: { data: ManagementData; act: Act; busy: boolean }) {
  const direct = readSettings(data.settings).contactLinks;
  return (
    <div className="mt-12 border-t pt-10">
      <h3 className="mb-5 font-display text-2xl">Liens des messages</h3>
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
          Accès direct aussi depuis les adresses et numéros saisis par les invités
          <span className="block text-xs text-muted-foreground">
            Le lien de chaque message ouvre la page concernée, sans connexion. Vers l’adresse de
            connexion d’un destinataire, c’est toujours le cas. Coché : les messages envoyés aux
            adresses e-mail et numéros WhatsApp que les invités ont saisis pour leurs proches
            portent aussi ce lien d’accès au groupe ; une adresse ou un numéro mal saisi donnerait
            donc cet accès à un inconnu. Décoché : ces messages ouvrent la page de connexion.
          </span>
        </span>
      </label>
    </div>
  );
}

/**
 * Whether administrators confirm their sign-in with a second step. Applied at
 * once, not with the form: switching it off is asked twice, because the
 * e-mail code then becomes the only thing between a stranger and the guests'
 * details.
 */
function AdminSignIn({ data, act, busy }: { data: ManagementData; act: Act; busy: boolean }) {
  const cache = useQueryClient();
  const twoStep = readSettings(data.settings).adminTwoStep;
  async function change(required: boolean) {
    if (
      !required &&
      !window.confirm(
        "Désactiver la seconde vérification ? Le code reçu par e-mail suffira alors pour ouvrir l’administration et les coordonnées des invités.",
      )
    )
      return;
    if (await act({ kind: "settings", values: { adminTwoStep: required } }))
      // The portal asks again whether this session may stay: switched on, it shows the second step.
      await cache.invalidateQueries({ queryKey: ["admin-identity"] });
  }
  return (
    <div className="mt-12 border-t pt-10">
      <h3 className="mb-5 font-display text-2xl">Connexion des administrateurs</h3>
      <label className="flex items-start gap-3 text-sm">
        <Checkbox
          className="mt-0.5"
          checked={twoStep}
          disabled={busy}
          onCheckedChange={(v) => void change(v === true)}
        />
        <span>
          Demander une seconde vérification à la connexion
          <span className="block text-xs text-muted-foreground">
            Coché : après le code reçu par e-mail, un code d’une application d’authentification est
            demandé. Décoché : le code reçu par e-mail suffit.
          </span>
        </span>
      </label>
    </div>
  );
}
