import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Save, ShieldCheck, Smartphone, UserRound } from "lucide-react";
import { Panel } from "./admin-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "./wedding-fields";
import { saveAdminPhone } from "@/lib/admin.functions";
import { readSettings } from "@/lib/wedding-settings";
import { supabase } from "@/integrations/supabase/client";
import type { ManagementData, ManageInput } from "@/lib/wedding.functions";

type Act = (input: ManageInput) => Promise<boolean>;

/** A password an administrator sets for themselves is at least this long. */
export const adminPasswordLength = 12;

/**
 * Everything about signing in, in one place: the code by phone, offered to
 * guests and administrators once WhatsApp has approved a template for it; the
 * number and the password of the administrator who is reading; and the second
 * step. Each line is applied at once, not with the form above it.
 */
export function SignInSettings({
  data,
  act,
  busy,
}: {
  data: ManagementData;
  act: Act;
  busy: boolean;
}) {
  const cache = useQueryClient();
  const savePhone = useServerFn(saveAdminPhone);
  const settings = readSettings(data.settings);
  const [template, setTemplate] = useState(settings.codeTemplate);
  const [userId, setUserId] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [note, setNote] = useState("");
  const [working, setWorking] = useState(false);
  const recorded = settings.adminPhones[userId] ?? "";

  // Whose settings these are: the number shown is the one of the administrator signed in.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const user = (await supabase.auth.getUser?.())?.data.user;
      if (alive && user) setUserId(user.id);
    })();
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => setPhone(recorded), [recorded]);

  async function changeTwoStep(required: boolean) {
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
  async function saveTemplate(event: FormEvent) {
    event.preventDefault();
    await act({ kind: "settings", values: { codeTemplate: template.trim() } });
  }
  async function saveNumber(event: FormEvent) {
    event.preventDefault();
    setWorking(true);
    setNote("");
    try {
      const saved = await savePhone({ data: { phone: phone.trim() } });
      await cache.invalidateQueries({ queryKey: ["wedding-management"] });
      setNote(saved.phone ? `Numéro enregistré : ${saved.phone}.` : "Numéro retiré.");
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Le numéro n’a pas pu être enregistré.");
    } finally {
      setWorking(false);
    }
  }
  async function savePassword(event: FormEvent) {
    event.preventDefault();
    setWorking(true);
    setNote("");
    try {
      const { error } = await supabase.auth.updateUser({ password });
      setNote(
        error
          ? "Le mot de passe n’a pas pu être enregistré. Reconnectez-vous puis réessayez."
          : "Mot de passe enregistré : il ouvre l’administration avec votre adresse e-mail.",
      );
      if (!error) setPassword("");
    } finally {
      setWorking(false);
    }
  }

  return (
    <>
      <Panel
        title="Connexion : code par téléphone"
        icon={Smartphone}
        note={
          <>
            Invités et administrateurs choisissent à la connexion : un code reçu par e-mail, un code
            reçu par téléphone, ou un mot de passe. Le code par téléphone part sur WhatsApp, qui ne
            l’accepte que dans un modèle de la catégorie « Authentification », distinct du modèle
            des messages, avec le bouton « Copier le code ». Créez-le dans le gestionnaire WhatsApp
            dans les mêmes langues que le modèle des messages, attendez son approbation, puis
            indiquez son nom ici. Les codes de langue sont ceux de Messages → Réglages WhatsApp.
            Chaque code envoyé est un message facturé par WhatsApp.
          </>
        }
      >
        <form
          onSubmit={saveTemplate}
          className="grid max-w-xl items-end gap-4 sm:grid-cols-[1fr_auto]"
        >
          <Field label="Nom du modèle d’authentification approuvé">
            <Input
              placeholder="code_de_connexion"
              value={template}
              maxLength={512}
              onChange={(e) => setTemplate(e.target.value)}
            />
          </Field>
          <Button variant="outline" disabled={busy || template.trim() === settings.codeTemplate}>
            <Save />
            Enregistrer le modèle
          </Button>
        </form>
        <label className="mt-5 flex items-start gap-3 text-sm">
          <Checkbox
            className="mt-0.5"
            checked={settings.phoneCodes}
            disabled={busy || (!settings.codeTemplate && !settings.phoneCodes)}
            onCheckedChange={(v) =>
              void act({ kind: "settings", values: { phoneCodes: v === true } })
            }
          />
          <span>
            Envoyer les codes demandés par téléphone
            <span className="block text-xs text-muted-foreground">
              Décoché : le choix « Code par téléphone » répond qu’il n’est pas encore disponible. Un
              invité reçoit son code au numéro WhatsApp que son groupe a donné avec son accord ; ce
              numéro ouvre alors l’espace du groupe.
            </span>
          </span>
        </label>
      </Panel>
      <Panel
        title="Connexion : mon accès"
        icon={UserRound}
        note="Ce que vous enregistrez ici ne vaut que pour votre propre compte d’administrateur."
      >
        <div className="grid max-w-3xl gap-6 sm:grid-cols-2">
          <form onSubmit={saveNumber} className="grid content-start gap-3">
            <Field label="Mon numéro WhatsApp, pour recevoir mon code">
              <Input
                type="tel"
                autoComplete="tel"
                placeholder="+33 6 12 34 56 78"
                value={phone}
                maxLength={30}
                onChange={(e) => setPhone(e.target.value)}
              />
            </Field>
            <div>
              <Button variant="outline" disabled={busy || working || phone.trim() === recorded}>
                <Save />
                Enregistrer mon numéro
              </Button>
            </div>
          </form>
          <form onSubmit={savePassword} className="grid content-start gap-3">
            <Field label={`Mon mot de passe (${adminPasswordLength} caractères au moins)`}>
              <Input
                type="password"
                autoComplete="new-password"
                value={password}
                minLength={adminPasswordLength}
                maxLength={72}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            <div>
              <Button
                variant="outline"
                disabled={busy || working || password.length < adminPasswordLength}
              >
                <Save />
                Enregistrer mon mot de passe
              </Button>
            </div>
          </form>
        </div>
        {note && (
          <p role="status" className="mt-4 border-l-2 border-stationery-gold pl-4 text-sm">
            {note}
          </p>
        )}
      </Panel>
      <Panel title="Connexion : seconde vérification" icon={ShieldCheck}>
        <label className="flex items-start gap-3 text-sm">
          <Checkbox
            className="mt-0.5"
            checked={settings.adminTwoStep}
            disabled={busy}
            onCheckedChange={(v) => void changeTwoStep(v === true)}
          />
          <span>
            Demander une seconde vérification à la connexion
            <span className="block text-xs text-muted-foreground">
              Coché : après le code ou le mot de passe, un code d’une application d’authentification
              est demandé aux administrateurs. Décoché : le code ou le mot de passe suffit.
            </span>
          </span>
        </label>
      </Panel>
    </>
  );
}
