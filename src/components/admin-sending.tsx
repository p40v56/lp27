import { useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CircleCheck, CircleDashed, MailCheck, MessageCircle, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "./wedding-fields";
import { readSettings } from "@/lib/wedding-settings";
import type { WeddingLocale } from "@/lib/wedding-copy";
import {
  sendTestEmail,
  sendTestWhatsApp,
  type ManagementData,
  type ManageInput,
} from "@/lib/wedding.functions";

type Act = (input: ManageInput) => Promise<boolean>;
type Props = {
  data: ManagementData;
  act: Act;
  busy: boolean;
  refresh: () => Promise<unknown>;
};

function Proof({ done, yes, no }: { done: boolean; yes: string; no: string }) {
  return (
    <p className="flex items-center gap-2 text-sm">
      {done ? (
        <>
          <CircleCheck className="size-4 shrink-0 text-primary" />
          {yes}
        </>
      ) : (
        <>
          <CircleDashed className="size-4 shrink-0 text-muted-foreground" />
          {no}
        </>
      )}
    </p>
  );
}

/**
 * Everything that decides whether a message really leaves the site: for
 * e-mail, the address it is sent from, a test that proves the address works,
 * and the two switches; for WhatsApp, the approved template, a test and its
 * switch; then what the project is connected to. Nothing can be switched on
 * before its test succeeded.
 */
export function SendingSetup(props: Props) {
  return (
    <>
      <MailSetup {...props} />
      <WhatsAppSetup {...props} />
      <Connections data={props.data} />
    </>
  );
}

function MailSetup({ data, act, busy, refresh }: Props) {
  const settings = readSettings(data.settings);
  const test = useServerFn(sendTestEmail);
  const [email, setEmail] = useState(settings.senderEmail);
  const [name, setName] = useState(settings.senderName);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState("");
  const changed =
    email.trim().toLowerCase() !== settings.senderEmail || name.trim() !== settings.senderName;

  async function save(e: FormEvent) {
    e.preventDefault();
    setMessage("");
    await act({ kind: "settings", values: { senderEmail: email, senderName: name } });
  }
  async function runTest() {
    setTesting(true);
    setMessage("");
    try {
      const result = await test({ data: { origin: window.location.origin } });
      await refresh();
      setMessage(
        `E-mail de test accepté, envoyé à ${result.to}. Vérifiez qu’il arrive bien (et pas dans les indésirables), puis activez les envois.`,
      );
    } catch (error) {
      setMessage(error instanceof Error && error.message ? error.message : "Test impossible.");
    } finally {
      setTesting(false);
    }
  }

  return (
    <section className="mb-14 max-w-3xl border-b pb-10" aria-labelledby="sending-setup">
      <h2 id="sending-setup" className="font-display text-3xl">
        Réglages d’envoi
      </h2>
      <p className="mt-3 text-sm text-muted-foreground">
        Les e-mails partent de cette adresse, qui doit appartenir au domaine vérifié chez votre
        service d’e-mail.
      </p>
      <form onSubmit={save} className="mt-6 grid items-end gap-5 sm:grid-cols-[1fr_1fr_auto]">
        <Field label="Adresse d’expédition">
          <Input
            type="email"
            placeholder="mariage@votre-domaine.fr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={200}
            required
          />
        </Field>
        <Field label="Nom affiché (facultatif)">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </Field>
        <Button disabled={busy || !changed}>
          <Save />
          Enregistrer
        </Button>
      </form>

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Button
          type="button"
          variant="outline"
          disabled={busy || testing || changed || !settings.senderEmail}
          onClick={() => void runTest()}
        >
          <MailCheck />
          {testing ? "Envoi du test…" : "M’envoyer un e-mail de test"}
        </Button>
        <Proof
          done={settings.senderVerified}
          yes="Adresse prouvée par un e-mail de test"
          no="Adresse pas encore testée"
        />
      </div>
      {message && (
        <p role="status" className="mt-4 border-l-2 border-stationery-gold pl-4 text-sm">
          {message}
        </p>
      )}

      <div className="mt-8 space-y-4">
        <label className="flex items-start gap-3 text-sm">
          <Checkbox
            className="mt-0.5"
            checked={settings.sendingEnabled}
            disabled={busy || !settings.senderVerified}
            onCheckedChange={(v) =>
              void act({ kind: "settings", values: { sendingEnabled: v === true } })
            }
          />
          <span>
            Autoriser l’envoi réel des e-mails aux invités
            <span className="block text-xs text-muted-foreground">
              Décoché, chaque message reste une simulation. Coché, rien ne part non plus sans votre
              confirmation, message par message.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <Checkbox
            className="mt-0.5"
            checked={settings.accessEmailEnabled}
            disabled={busy || !settings.senderVerified}
            onCheckedChange={(v) =>
              void act({ kind: "settings", values: { accessEmailEnabled: v === true } })
            }
          />
          <span>
            Autoriser les invités à recevoir un code de connexion par e-mail
            <span className="block text-xs text-muted-foreground">
              Un invité qui a perdu son lien saisit son adresse sur la page d’accueil et reçoit un
              code à usage unique.
            </span>
          </span>
        </label>
        {!settings.senderVerified && (
          <p className="text-xs text-muted-foreground">
            Ces deux réglages se débloquent après un e-mail de test réussi.
          </p>
        )}
      </div>
    </section>
  );
}

const templateLanguages: { locale: WeddingLocale; label: string; example: string }[] = [
  { locale: "fr", label: "Français", example: "fr" },
  { locale: "en", label: "Anglais", example: "en" },
  { locale: "ar", label: "Arabe", example: "ar" },
  { locale: "ar-Latn", label: "Libanais latin", example: "" },
];

/**
 * Automatic WhatsApp messages: the template WhatsApp approved, the language
 * codes it was approved under, a test to one's own number, and the switch.
 */
function WhatsAppSetup({ data, act, busy, refresh }: Props) {
  const settings = readSettings(data.settings);
  const connected = data.sendingStatus?.whatsapp === true;
  const test = useServerFn(sendTestWhatsApp);
  const [template, setTemplate] = useState(settings.whatsappTemplate);
  const [codes, setCodes] = useState(settings.whatsappLanguages);
  const [number, setNumber] = useState("");
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState("");
  const changed =
    template.trim() !== settings.whatsappTemplate ||
    templateLanguages.some(
      ({ locale }) => codes[locale].trim() !== settings.whatsappLanguages[locale],
    );

  async function save(e: FormEvent) {
    e.preventDefault();
    setMessage("");
    await act({
      kind: "settings",
      values: { whatsappTemplate: template.trim(), whatsappLanguages: codes },
    });
  }
  async function runTest() {
    setTesting(true);
    setMessage("");
    try {
      const result = await test({ data: { number, origin: window.location.origin } });
      await refresh();
      setMessage(
        `Message de test accepté par WhatsApp pour le ${result.to}. Vérifiez qu’il arrive bien, puis activez l’envoi automatique.`,
      );
    } catch (error) {
      setMessage(error instanceof Error && error.message ? error.message : "Test impossible.");
    } finally {
      setTesting(false);
    }
  }

  return (
    <section className="mb-14 max-w-3xl border-b pb-10" aria-labelledby="whatsapp-setup">
      <h2 id="whatsapp-setup" className="font-display text-3xl">
        WhatsApp automatique
      </h2>
      <p className="mt-3 text-sm text-muted-foreground">
        WhatsApp n’accepte, pour écrire le premier, qu’un modèle de message approuvé à l’avance. Le
        modèle doit contenir deux variables dans son texte : {"{{1}}"} reçoit votre message,{" "}
        {"{{2}}"} le lien vers le site. Tant que ce réglage n’est pas activé, WhatsApp reste un
        envoi à la main.
      </p>
      <div className="mt-4">
        <Proof
          done={connected}
          yes="Compte WhatsApp connecté au projet"
          no="Compte WhatsApp Business pas encore relié au projet (connecteur absent)"
        />
      </div>
      <form onSubmit={save} className="mt-6 grid gap-5">
        <Field label="Nom du modèle approuvé">
          <Input
            placeholder="message_des_maries"
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            maxLength={512}
          />
        </Field>
        <fieldset>
          <legend className="text-sm">
            Code de langue du modèle, pour chaque langue du site
            <span className="block text-xs text-muted-foreground">
              Laissez vide une langue sans modèle : ses invités reçoivent celui de la langue par
              défaut du site.
            </span>
          </legend>
          <div className="mt-3 grid gap-4 sm:grid-cols-4">
            {templateLanguages.map(({ locale, label, example }) => (
              <Field key={locale} label={label}>
                <Input
                  placeholder={example}
                  value={codes[locale]}
                  onChange={(e) => setCodes((old) => ({ ...old, [locale]: e.target.value }))}
                  maxLength={10}
                />
              </Field>
            ))}
          </div>
        </fieldset>
        <div>
          <Button disabled={busy || !changed}>
            <Save />
            Enregistrer le modèle
          </Button>
        </div>
      </form>

      <div className="mt-6 grid items-end gap-4 sm:grid-cols-[1fr_auto]">
        <Field label="Votre numéro WhatsApp, pour le test">
          <Input
            type="tel"
            placeholder="+33 6 12 34 56 78"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            maxLength={30}
          />
        </Field>
        <Button
          type="button"
          variant="outline"
          disabled={
            busy || testing || changed || !connected || !settings.whatsappTemplate || !number.trim()
          }
          onClick={() => void runTest()}
        >
          <MessageCircle />
          {testing ? "Envoi du test…" : "M’envoyer un WhatsApp de test"}
        </Button>
      </div>
      <div className="mt-4">
        <Proof
          done={settings.whatsappVerified}
          yes="Modèle prouvé par un message de test"
          no="Modèle pas encore testé"
        />
      </div>
      {message && (
        <p role="status" className="mt-4 border-l-2 border-stationery-gold pl-4 text-sm">
          {message}
        </p>
      )}

      <label className="mt-8 flex items-start gap-3 text-sm">
        <Checkbox
          className="mt-0.5"
          checked={settings.whatsappEnabled}
          disabled={busy || !settings.whatsappVerified}
          onCheckedChange={(v) =>
            void act({ kind: "settings", values: { whatsappEnabled: v === true } })
          }
        />
        <span>
          Envoyer les messages WhatsApp automatiquement
          <span className="block text-xs text-muted-foreground">
            Seuls les numéros dont le propriétaire a donné son accord reçoivent un message. Une
            réponse « STOP » désinscrit le numéro. Rien ne part sans votre confirmation, message par
            message.
          </span>
        </span>
      </label>
    </section>
  );
}

/** What the project is wired to, and the addresses to give to each service. */
function Connections({ data }: { data: ManagementData }) {
  const status = data.sendingStatus;
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const rows = [
    {
      done: status?.job === true,
      yes: "Tâche planifiée : clé du planificateur présente",
      no: "Tâche planifiée : pas encore en place (les messages programmés ne partiraient pas)",
      address: "/api/public/jobs/sends",
    },
    {
      done: status?.mailTracking === true,
      yes: "Suivi des e-mails (reçu, rejeté) : secret présent",
      no: "Suivi des e-mails (reçu, rejeté) : secret manquant",
      address: "/api/public/hooks/resend",
    },
    {
      done: status?.whatsappTracking === true,
      yes: "Suivi WhatsApp (reçu, refusé, STOP) : transmis par le connecteur WhatsApp Business",
      no: "Suivi WhatsApp (reçu, refusé, STOP) : connecteur WhatsApp Business non relié",
      address: "/api/public/whatsapp/webhook",
    },
  ];
  return (
    <section className="mb-14 max-w-3xl border-b pb-10" aria-labelledby="sending-connections">
      <h2 id="sending-connections" className="font-display text-3xl">
        Suivi et envois programmés
      </h2>
      <p className="mt-3 text-sm text-muted-foreground">
        Ces trois branchements se font en dehors de cette page. Chaque adresse est celle à donner au
        service concerné.
      </p>
      <ul className="mt-6 space-y-5">
        {rows.map((row) => (
          <li key={row.address}>
            <Proof done={row.done} yes={row.yes} no={row.no} />
            <code className="mt-1 block break-all ps-6 text-xs text-muted-foreground">
              {origin}
              {row.address}
            </code>
          </li>
        ))}
      </ul>
    </section>
  );
}
