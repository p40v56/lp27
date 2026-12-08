import { useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CalendarClock,
  Check,
  Eye,
  History,
  MessageCircle,
  PenLine,
  RotateCcw,
  Send,
  X,
  type LucideIcon,
} from "lucide-react";
import { PageHead, Panel } from "./admin-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Field, Choice } from "./wedding-fields";
import {
  cancelScheduledSend,
  continueSend,
  prepareMessage,
  retrySend,
  scheduleSend,
  startSend,
  type ManagementData,
} from "@/lib/wedding.functions";
import { readSettings } from "@/lib/wedding-settings";
import { mailLink, readSendKind, whatsappLink, type LinkPage } from "@/lib/mail";

export type MessageKind = "announcement" | "reminder" | "invitation" | "seating";
export type MessagePreset = { kind: MessageKind; groups: string[]; subject: string; body: string };

const statusLabels: Record<string, string> = {
  dry_run: "Simulé",
  queued: "En attente",
  sent: "Envoyé",
  delivered: "Reçu",
  failed: "Échec",
  skipped: "Non envoyé",
};
const languageNames: Record<string, string> = {
  fr: "français",
  en: "anglais",
  ar: "arabe",
  "ar-Latn": "libanais latin",
};
const manualWhatsApp = "WhatsApp : envoi à la main";
/** The pages a message's link can open, as the administrators know them. */
const pageNames: { value: LinkPage; label: string }[] = [
  { value: "card", label: "Le faire-part" },
  { value: "itinerary", label: "Le programme" },
  { value: "replies", label: "Votre réponse" },
  { value: "dresscode", label: "Dress code" },
  { value: "travel", label: "Venir et séjourner" },
  { value: "playlist", label: "Vos chansons" },
  { value: "seating", label: "Trouver ma table" },
  { value: "photos", label: "Anecdote" },
];
const channelNames: Record<string, string> = { email: "E-mail", whatsapp: "WhatsApp" };
const when = (instant: string) =>
  new Date(instant).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });

/** The composer stands in a frame on its page, and bare inside a dialog that already names it. */
function Frame({
  framed,
  title,
  icon,
  children,
}: {
  framed: boolean;
  title: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return framed ? (
    <Panel title={title} icon={icon}>
      {children}
    </Panel>
  ) : (
    <>{children}</>
  );
}

/**
 * Composes a message, shows the exact recipients and text before anything
 * leaves, then keeps it as a simulation, really sends it a few messages at a
 * time with the count shown as it goes, or programmes it for a later time.
 * WhatsApp leaves on its own once its template is set up and switched on;
 * until then it is written by hand: a link opens the chat with the text ready.
 * A reminder is written to each person who still owes an answer; the link of
 * every message opens the page it is about.
 */
export function MessageManager({ data, preset }: { data: ManagementData; preset?: MessagePreset }) {
  const prepare = useServerFn(prepareMessage);
  const cache = useQueryClient();
  const [groups, setGroups] = useState<string[]>(preset?.groups ?? []);
  const [kind, setKind] = useState<MessageKind>(preset?.kind ?? "announcement");
  // The page an announcement's link opens; the other kinds each have their own.
  const [chosenPage, setChosenPage] = useState<LinkPage>("card");
  const page = kind === "announcement" ? chosenPage : readSendKind(kind).page;
  const [subject, setSubject] = useState(preset?.subject ?? "");
  const [body, setBody] = useState(preset?.body ?? "");
  const [channels, setChannels] = useState<("email" | "whatsapp")[]>(["email", "whatsapp"]);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof prepare>> | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const begin = useServerFn(startSend);
  const carryOn = useServerFn(continueSend);
  const again = useServerFn(retrySend);
  const later = useServerFn(scheduleSend);
  const cancel = useServerFn(cancelScheduledSend);
  // The date and time, on this device's clock, a message is programmed for.
  const [at, setAt] = useState("");
  // While messages are leaving: how many are done, out of how many.
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const settings = readSettings(data.settings);
  const live = settings.sendingEnabled && settings.senderVerified;
  const whatsappAuto =
    settings.whatsappEnabled && settings.whatsappVerified && !!settings.whatsappTemplate;
  const languages = [...new Set(data.groups.map((g) => g.preferred_language))];
  // What a hand-written WhatsApp message says: the text, then the way to the page meant.
  // (Written by hand, it carries no personal link: its reader signs in.)
  const whatsappText = (text: string, to: LinkPage = page) =>
    `${text}\n\n${mailLink(to, window.location.origin)}`;

  /** Sends what is waiting for one message, a few at a time, until nothing is left. */
  async function run(sendId: string, total: number) {
    let done = 0;
    let failed = 0;
    let held = "";
    setProgress({ done, total });
    try {
      for (;;) {
        const step = await carryOn({ data: { sendId, origin: window.location.origin } });
        done += step.sent + step.failed;
        failed += step.failed;
        held = step.blocked ?? "";
        setProgress({ done, total: Math.max(total, done + step.remaining) });
        if (!step.remaining) break;
        // Asked to slow down: wait a moment. Nothing moved and no such request: stop rather than loop.
        if (step.slowed) await new Promise((resolve) => setTimeout(resolve, 2000));
        else if (!step.sent && !step.failed) break;
      }
      setMessage(
        (failed
          ? `${done - failed} message(s) envoyé(s), ${failed} en échec : voir l’historique pour réessayer.`
          : `${done} message(s) envoyé(s).`) + (held ? ` Le reste attend : ${held}` : ""),
      );
    } catch (e) {
      setMessage(
        `${e instanceof Error ? e.message : "Envoi interrompu."} ${done} message(s) parti(s) ; le reste attend dans l’historique.`,
      );
    } finally {
      setProgress(null);
      await cache.invalidateQueries({ queryKey: ["wedding-management"] });
    }
  }
  async function sendForReal() {
    if (!preview) return;
    const ready = preview.destinations.filter((d) => d.status === "queued");
    const mails = ready.filter((d) => d.channel === "email").length;
    const chats = ready.length - mails;
    const target = [
      mails ? `${mails} adresse(s) e-mail` : "",
      chats ? `${chats} numéro(s) WhatsApp` : "",
    ]
      .filter(Boolean)
      .join(" et ");
    if (!window.confirm(`Envoyer réellement ce message à ${target} ?`)) return;
    setBusy(true);
    setMessage("");
    try {
      const started = await begin({ data: { groups, subject, body, channels, kind, page } });
      setPreview(null);
      await run(started.sendId, started.queued);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Envoi impossible.");
    } finally {
      setBusy(false);
    }
  }
  /** Keeps the message for the chosen time; the scheduled job sends it then. */
  async function schedule() {
    const instant = new Date(at);
    if (!at || Number.isNaN(instant.getTime())) return;
    setBusy(true);
    setMessage("");
    try {
      const kept = await later({
        data: {
          groups,
          subject,
          body,
          channels,
          kind,
          page,
          at: instant.toISOString(),
          origin: window.location.origin,
        },
      });
      setPreview(null);
      setAt("");
      await cache.invalidateQueries({ queryKey: ["wedding-management"] });
      setMessage(
        `Message programmé pour le ${when(instant.toISOString())}. Ses destinataires seront établis à ce moment-là.` +
          (kept.jobReady
            ? ""
            : " Attention : la tâche planifiée du projet n’est pas encore en place ; sans elle, rien ne partira."),
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Programmation impossible.");
    } finally {
      setBusy(false);
    }
  }
  async function unschedule(sendId: string) {
    if (!window.confirm("Annuler ce message programmé ?")) return;
    setBusy(true);
    setMessage("");
    try {
      await cancel({ data: { sendId } });
      await cache.invalidateQueries({ queryKey: ["wedding-management"] });
      setMessage("Message programmé annulé.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Annulation impossible.");
    } finally {
      setBusy(false);
    }
  }
  async function resume(sendId: string, retry: boolean) {
    setBusy(true);
    setMessage("");
    try {
      if (retry) await again({ data: { sendId } });
      const waiting = data.deliveries.filter(
        (d) => d.send_id === sendId && (d.status === "queued" || (retry && d.status === "failed")),
      ).length;
      await run(sendId, waiting);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Envoi impossible.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(e?: FormEvent, record = false) {
    e?.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const result = await prepare({
        data: { groups, subject, body, channels, kind, page, record },
      });
      setPreview(result);
      if (record) {
        await cache.invalidateQueries({ queryKey: ["wedding-management"] });
        setMessage("Simulation enregistrée. Aucun message n’a quitté le site.");
        setPreview(null);
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Simulation impossible.");
    } finally {
      setBusy(false);
    }
  }

  // How a message would leave right now, said before anything is written.
  const status = `${
    live
      ? `Envoi réel des e-mails activé, depuis ${settings.senderEmail}`
      : "Simulation uniquement : l’envoi réel des e-mails n’est pas activé"
  } · ${
    whatsappAuto
      ? `WhatsApp : envoi automatique avec le modèle ${settings.whatsappTemplate}`
      : "WhatsApp : à la main, message pré-rempli"
  }`;

  return (
    <section>
      {preset ? (
        <p className="mb-6 text-sm text-muted-foreground">{status}</p>
      ) : (
        <PageHead title="Messages" note={status} />
      )}
      <Frame framed={!preset} title="Écrire un message" icon={PenLine}>
        <form onSubmit={submit} className="grid gap-8 lg:grid-cols-[260px_1fr]">
          <div>
            <Choice
              label="Type de message"
              value={kind}
              onChange={(v) => setKind(v as MessageKind)}
              options={[
                { value: "announcement", label: "Annonce" },
                { value: "invitation", label: "Invitation" },
                { value: "reminder", label: "Rappel RSVP" },
                { value: "seating", label: "Placement du jour J" },
              ]}
            />
            <div className="mt-4">
              {kind === "announcement" ? (
                <Choice
                  label="Le lien du message ouvre"
                  value={chosenPage}
                  onChange={(v) => setChosenPage(v as LinkPage)}
                  options={pageNames}
                />
              ) : (
                <p className="text-xs text-muted-foreground">
                  Le lien du message ouvre : {pageNames.find((p) => p.value === page)?.label}.
                </p>
              )}
            </div>
            <Button
              type="button"
              variant="link"
              className="my-3 px-0"
              onClick={() => setGroups(data.groups.map((g) => g.id))}
            >
              Sélectionner tous les groupes
            </Button>
            {languages.length > 1 && (
              <p className="mb-3 text-xs text-muted-foreground">
                Le message part tel qu’il est écrit. Pour écrire dans chaque langue, choisissez :{" "}
                {languages.map((language) => (
                  <Button
                    key={language}
                    type="button"
                    variant="link"
                    className="h-auto px-1 py-0 text-xs"
                    onClick={() =>
                      setGroups(
                        data.groups
                          .filter((g) => g.preferred_language === language)
                          .map((g) => g.id),
                      )
                    }
                  >
                    groupes en {languageNames[language] ?? language}
                  </Button>
                ))}
              </p>
            )}
            <div className="space-y-4">
              {data.groups.map((g) => (
                <label key={g.id} className="flex items-start gap-3 text-sm">
                  <Checkbox
                    checked={groups.includes(g.id)}
                    onCheckedChange={(v) =>
                      setGroups((old) => (v ? [...old, g.id] : old.filter((id) => id !== g.id)))
                    }
                  />
                  {g.display_name}
                </label>
              ))}
            </div>
          </div>
          <div className="space-y-5">
            <Field label="Objet">
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} required />
            </Field>
            <Field label="Message exact">
              <Textarea
                className="min-h-40"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                required
              />
            </Field>
            {kind === "reminder" && (
              <p className="text-xs text-muted-foreground">
                Un rappel est écrit à chaque personne dont la réponse manque, à l’adresse ou au
                numéro qu’elle a donné. Sans coordonnées pour elle, c’est le premier destinataire de
                son groupe qui est prévenu, avec le nom des personnes concernées. Le message précise
                à chacun ce qui manque.
              </p>
            )}
            {whatsappAuto && channels.includes("whatsapp") && (
              <p className="text-xs text-muted-foreground">
                Sur WhatsApp, le texte part sur une seule ligne, dans le modèle approuvé, suivi du
                lien vers le site ; au-delà de 700 caractères il est coupé.
              </p>
            )}
            <div className="flex gap-6">
              {(["email", "whatsapp"] as const).map((c) => (
                <label key={c} className="flex items-center gap-3 text-sm">
                  <Checkbox
                    checked={channels.includes(c)}
                    onCheckedChange={(v) =>
                      setChannels((old) => (v ? [...old, c] : old.filter((x) => x !== c)))
                    }
                  />
                  {c === "email" ? "E-mail" : "WhatsApp"}
                </label>
              ))}
            </div>
            <Button disabled={busy || !groups.length || !channels.length}>
              <Eye />
              Voir les destinataires et le message
            </Button>
          </div>
        </form>
        {progress && (
          <div className="mt-6" role="status">
            <p className="text-sm">
              Envoi en cours : {progress.done} / {progress.total}. Gardez cette page ouverte.
            </p>
            <progress
              className="mt-2 w-full max-w-md"
              value={progress.done}
              max={progress.total || 1}
            />
          </div>
        )}
        {message && !progress && (
          <p role="status" className="mt-6 border-l-2 border-stationery-gold pl-4 text-sm">
            {message}
          </p>
        )}
      </Frame>
      {!preset && (
        <Panel title="Historique" icon={History} flush>
          {!data.sends.length && <p className="admin-empty">Aucun message pour le moment.</p>}
          {data.sends.map((send) => {
            const rows = data.deliveries.filter((d) => d.send_id === send.id);
            const count = (status: string) => rows.filter((d) => d.status === status).length;
            // Programmed and not yet started: its recipients are worked out when the time comes.
            const pending = !send.dry_run && !!send.scheduled_at && !rows.length;
            return (
              <div key={send.id} className="admin-entry">
                <p className="font-medium">
                  {send.subject}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    ·{" "}
                    {send.dry_run
                      ? "Simulation"
                      : pending && send.scheduled_at
                        ? `Programmé pour le ${when(send.scheduled_at)}`
                        : `Envoi réel : ${count("sent") + count("delivered")} envoyé(s)${count("delivered") ? `, dont ${count("delivered")} reçu(s)` : ""}${count("failed") ? `, ${count("failed")} en échec` : ""}${count("queued") ? `, ${count("queued")} en attente` : ""}`}
                  </span>
                </p>
                <time className="text-xs text-muted-foreground">
                  {new Date(send.created_at).toLocaleString("fr-FR")}
                </time>
                {pending && (
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <p className="text-sm text-muted-foreground">
                      {send.channels.map((c) => channelNames[c] ?? c).join(" et ")} ·{" "}
                      {send.group_ids.length} groupe(s) · destinataires établis au moment de l’envoi
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void unschedule(send.id)}
                    >
                      <X />
                      Annuler
                    </Button>
                  </div>
                )}
                {!send.dry_run && (count("queued") > 0 || count("failed") > 0) && (
                  <div className="mt-3 flex flex-wrap gap-3">
                    {count("queued") > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void resume(send.id, false)}
                      >
                        <Send />
                        Reprendre l’envoi ({count("queued")})
                      </Button>
                    )}
                    {count("failed") > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void resume(send.id, true)}
                      >
                        <RotateCcw />
                        Réessayer les échecs ({count("failed")})
                      </Button>
                    )}
                  </div>
                )}
                <div className="mt-3 space-y-2">
                  {rows.map((d) => (
                    <p key={d.id} className="break-all text-sm">
                      {d.channel} · {d.destination} · {statusLabels[d.status] ?? d.status}
                      {d.reason ? ` · ${d.reason}` : ""}
                      {d.channel === "whatsapp" && d.reason?.startsWith(manualWhatsApp) && (
                        <a
                          className="ms-2 inline-flex items-center gap-1 text-primary underline underline-offset-4"
                          href={whatsappLink(
                            d.destination,
                            whatsappText(send.body, readSendKind(send.kind).page),
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <MessageCircle className="size-4" />
                          Ouvrir WhatsApp
                        </a>
                      )}
                    </p>
                  ))}
                </div>
              </div>
            );
          })}
        </Panel>
      )}
      <Dialog open={!!preview} onOpenChange={(v) => !v && setPreview(null)}>
        <DialogContent className="max-h-[85svh] max-w-2xl overflow-y-auto">
          <DialogTitle>{preview?.subject}</DialogTitle>
          <DialogDescription>
            Rien n’est encore parti. Vérifiez le texte et les destinataires.
          </DialogDescription>
          <p className="whitespace-pre-wrap text-sm leading-6">{preview?.body}</p>
          {preview && !preview.destinations.length && (
            <p className="text-sm text-muted-foreground">
              Aucun destinataire pour cette sélection.
            </p>
          )}
          <div className="divide-y">
            {preview?.destinations.map((d) => (
              <p key={`${d.channel}-${d.destination}`} className="break-all py-3 text-sm">
                {d.channel} · {d.destination}
                {d.manual && (
                  <a
                    className="ms-2 inline-flex items-center gap-1 text-primary underline underline-offset-4"
                    href={whatsappLink(d.destination, whatsappText(preview.body))}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <MessageCircle className="size-4" />
                    Ouvrir WhatsApp
                  </a>
                )}
                <span className="block text-xs text-muted-foreground">
                  {d.status === "queued"
                    ? `${channelNames[d.channel] ?? d.channel} prêt à partir`
                    : "Pas d’envoi automatique"}
                  {d.reason ? ` · ${d.reason}` : ""}
                </span>
              </p>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            <Button
              disabled={
                busy ||
                !!preview?.sendingBlock ||
                !preview?.destinations.some((d) => d.status === "queued")
              }
              onClick={() => void sendForReal()}
            >
              <Send />
              {preview?.destinations.some((d) => d.status === "queued" && d.channel === "whatsapp")
                ? "Envoyer réellement"
                : "Envoyer réellement les e-mails"}{" "}
              ({preview?.destinations.filter((d) => d.status === "queued").length ?? 0})
            </Button>
            <Button
              variant="outline"
              disabled={busy || !preview?.destinations.length}
              onClick={() => submit(undefined, true)}
            >
              <Check />
              Enregistrer comme simulation
            </Button>
          </div>
          {preview?.sendingBlock && (
            <p className="text-xs text-muted-foreground">
              Envoi réel indisponible : {preview.sendingBlock}
            </p>
          )}
          <div className="mt-2 border-t pt-4">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Ou programmer l’envoi pour le">
                <Input
                  type="datetime-local"
                  value={at}
                  onChange={(e) => setAt(e.target.value)}
                  disabled={busy || !!preview?.sendingBlock}
                />
              </Field>
              <Button
                variant="outline"
                disabled={busy || !at || !!preview?.sendingBlock}
                onClick={() => void schedule()}
              >
                <CalendarClock />
                Programmer l’envoi
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Heure de cet appareil. La liste ci-dessus est celle d’aujourd’hui : à l’heure choisie,
              les destinataires sont établis à nouveau
              {kind === "reminder"
                ? " (seuls ceux qui n’ont toujours pas répondu sont relancés)"
                : ""}
              {preview && !preview.jobReady
                ? ". La tâche planifiée du projet n’est pas encore en place : sans elle, rien ne partira"
                : ""}
              .
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
