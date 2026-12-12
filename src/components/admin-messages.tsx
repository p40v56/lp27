import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CalendarClock,
  Check,
  Eye,
  History,
  MailCheck,
  MessageCircle,
  PenLine,
  Repeat,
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
  sendMessageTest,
  startSend,
  type ManagementData,
} from "@/lib/wedding.functions";
import { readSettings } from "@/lib/wedding-settings";
import { mailImageUrl, readMailImage } from "@/lib/site-description";
import {
  awaitingLine,
  composeMail,
  concernsLine,
  mailFrame,
  mailLink,
  readAwaiting,
  readSendKind,
  weddingOf,
  whatsappLink,
  type LinkPage,
} from "@/lib/mail";
import {
  audienceKind,
  audiencePeople,
  audienceReach,
  audienceSummary,
  destinationLocale,
  everyone,
  languageWord,
  messageLocales,
  readStoredMessage,
  replyFilters,
  sendText,
  seriesDates,
  seriesDays,
  textFor,
  writtenLocales,
  type Audience,
  type MessageTexts,
  type ReplyFilter,
} from "@/lib/message-spec";
import { goalNames, goalStarts, messageGoals, type MessageGoal } from "@/lib/message-templates";
import { guestText } from "@/lib/wedding-rules";
import { localeDirection, type WeddingLocale } from "@/lib/wedding-copy";

/** What another page asks this one to start from: a goal, and the people already picked. */
export type MessagePreset = { goal: MessageGoal; audience?: Partial<Audience> };

const statusLabels: Record<string, string> = {
  dry_run: "Simulé",
  queued: "En attente",
  sent: "Envoyé",
  delivered: "Reçu",
  failed: "Échec",
  skipped: "Non envoyé",
};
const manualWhatsApp = "WhatsApp : envoi à la main";
/** The pages a message's button can open, as the administrators know them. */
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
const pageName = (page: LinkPage) => pageNames.find((p) => p.value === page)?.label ?? "";
const replyNames: Record<ReplyFilter, string> = {
  any: "Peu importe la réponse",
  missing: "Réponse manquante",
  answered: "Réponse complète",
  coming: "Viennent (au moins un moment)",
  notComing: "Ne viennent pas",
};
const channelNames: Record<string, string> = { email: "E-mail", whatsapp: "WhatsApp" };
const tabNames: Record<WeddingLocale, string> = {
  fr: "Français",
  en: "Anglais",
  ar: "Arabe",
};
// "No moment in particular" and "every language": a choice cannot be empty.
const any = "all";
const when = (instant: string) =>
  new Date(instant).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });
const plain = (value: string) => value.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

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

/** One step of the composer: its number, its name, one line saying what is decided there. */
function Step({
  number,
  title,
  note,
  children,
}: {
  number: number;
  title: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="message-step" aria-label={title}>
      <header>
        <span className="message-step-number" aria-hidden="true">
          {number}
        </span>
        <h4>{title}</h4>
      </header>
      {note && <p className="message-step-note">{note}</p>}
      {children}
    </section>
  );
}

/** Something the site writes by itself, shown as such so that nobody types it twice. */
function Auto({ children, note = "ajouté par le site" }: { children: ReactNode; note?: string }) {
  return (
    <div className="mail-auto">
      {children}
      <span className="mail-auto-tag">{note}</span>
    </div>
  );
}

/**
 * Composes a message in four steps: what it is for, who receives it, what it
 * says in each language and which page its button opens, then how it leaves.
 * The people reached are counted while the message is written; the exact
 * destinations and words are shown before anything leaves. A message is then
 * kept as a simulation, really sent a few at a time, programmed for later, or,
 * for a reminder, programmed several times before the reply deadline.
 */
export function MessageManager({ data, preset }: { data: ManagementData; preset?: MessagePreset }) {
  const prepare = useServerFn(prepareMessage);
  const begin = useServerFn(startSend);
  const carryOn = useServerFn(continueSend);
  const again = useServerFn(retrySend);
  const later = useServerFn(scheduleSend);
  const cancel = useServerFn(cancelScheduledSend);
  const tryOut = useServerFn(sendMessageTest);
  const cache = useQueryClient();
  const settings = readSettings(data.settings);
  const main = settings.defaultLanguage;
  const live = settings.sendingEnabled && settings.senderVerified;
  const whatsappAuto =
    settings.whatsappEnabled && settings.whatsappVerified && !!settings.whatsappTemplate;

  const [goal, setGoal] = useState<MessageGoal>(preset?.goal ?? "inform");
  const [audience, setAudience] = useState<Audience>({
    ...everyone,
    reply: goalStarts[preset?.goal ?? "inform"].reply,
    ...preset?.audience,
  });
  const [page, setPage] = useState<LinkPage>(goalStarts[preset?.goal ?? "inform"].page);
  const [texts, setTexts] = useState<MessageTexts>(goalStarts[preset?.goal ?? "inform"].texts);
  const [tab, setTab] = useState<WeddingLocale>(main);
  const [channels, setChannels] = useState<("email" | "whatsapp")[]>(["email", "whatsapp"]);
  const [groupSearch, setGroupSearch] = useState("");
  const [guestSearch, setGuestSearch] = useState("");
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof prepare>> | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  // The date and time, on this device's clock, a message is programmed for.
  const [at, setAt] = useState("");
  // A series of reminders: how many days before the deadline, and at what time.
  const [seriesText, setSeriesText] = useState("30, 14, 7");
  const [seriesTime, setSeriesTime] = useState("10:00");
  // While messages are leaving: how many are done, out of how many.
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const events = data.events.filter((e) => e.published);
  const eventName = (id: string) => guestText(data.events.find((e) => e.id === id)?.name, "fr");
  const groupName = (id: string) => data.groups.find((g) => g.id === id)?.display_name ?? "";
  const guestName = (id: string) => data.guests.find((g) => g.id === id)?.name ?? "";
  const reminder = audienceKind(audience) === "reminder";

  // Who the message reaches, counted here the way the server will work it out.
  const places = useMemo(
    () => ({
      recipients: data.recipients.filter((r) => !r.revoked_at),
      contacts: data.contacts,
      guests: data.guests,
      groups: data.groups,
    }),
    [data],
  );
  const reach = useMemo(
    () =>
      audienceReach(
        audiencePeople(audience, {
          groups: data.groups,
          guests: data.guests,
          events: data.events.filter((e) => e.published),
          eligibility: data.eligibility,
          responses: data.responses,
          slots: data.slots,
        }),
        { channels, recipients: places.recipients, guests: data.guests, contacts: data.contacts },
      ),
    [audience, channels, data, places],
  );
  const localeOf = (row: { channel: string; destination: string }) =>
    destinationLocale(row.channel, row.destination, places, main);
  const readers = (locale: WeddingLocale) =>
    reach.rows.filter((row) => localeOf(row) === locale).length;
  // A language has its tab when someone reads it, when it is the main one, or once it is written.
  const tabs = messageLocales.filter(
    (locale) => locale === main || readers(locale) > 0 || !!texts[locale]?.body.trim(),
  );
  const shown = tabs.includes(tab) ? tab : main;
  const current = texts[shown] ?? { subject: "", body: "" };
  const write = (change: Partial<{ subject: string; body: string }>) =>
    setTexts((old) => ({ ...old, [shown]: { subject: "", body: "", ...old[shown], ...change } }));
  const kept: MessageTexts = {};
  for (const locale of writtenLocales(texts)) {
    const text = texts[locale];
    if (text) kept[locale] = text;
  }
  const input = { audience, texts: kept, channels, page };

  /** A goal sets who, which page and a first text; a text already changed by hand is kept. */
  function chooseGoal(next: MessageGoal) {
    const before = goalStarts[goal].texts;
    const untouched = messageLocales.every(
      (locale) =>
        (texts[locale]?.subject ?? "") === (before[locale]?.subject ?? "") &&
        (texts[locale]?.body ?? "") === (before[locale]?.body ?? ""),
    );
    setGoal(next);
    setPage(goalStarts[next].page);
    setAudience((old) => ({ ...old, reply: goalStarts[next].reply }));
    if (untouched) setTexts(goalStarts[next].texts);
  }

  // What still keeps the message from being checked; empty when it is ready.
  const problem = !channels.length
    ? "Cochez au moins un canal."
    : audience.scope === "groups" && !audience.groups.length
      ? "Cochez au moins un groupe."
      : audience.scope === "guests" && !audience.guests.length
        ? "Cochez au moins une personne."
        : !writtenLocales(texts).length
          ? "Écrivez le texte dans au moins une langue."
          : channels.includes("email") && !textFor(texts, main, main).subject
            ? "Indiquez l’objet de l’e-mail."
            : "";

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
      const started = await begin({ data: input });
      setPreview(null);
      await run(started.sendId, started.queued);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Envoi impossible.");
    } finally {
      setBusy(false);
    }
  }
  const jobWarning =
    " Attention : la tâche planifiée du projet n’est pas encore en place ; sans elle, rien ne partira.";
  /** Keeps the message for the chosen time; the scheduled job sends it then. */
  async function schedule() {
    const instant = new Date(at);
    if (!at || Number.isNaN(instant.getTime())) return;
    setBusy(true);
    setMessage("");
    try {
      const saved = await later({
        data: { ...input, at: instant.toISOString(), origin: window.location.origin },
      });
      setPreview(null);
      setAt("");
      await cache.invalidateQueries({ queryKey: ["wedding-management"] });
      setMessage(
        `Message programmé pour le ${when(instant.toISOString())}. Ses destinataires seront établis à ce moment-là.` +
          (saved.jobReady ? "" : jobWarning),
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Programmation impossible.");
    } finally {
      setBusy(false);
    }
  }
  /** Programmes the same reminder several times before the reply deadline. */
  async function scheduleSeries() {
    const { dates, past } = seriesDates(
      settings.rsvpDeadline,
      seriesDays(seriesText),
      seriesTime,
      new Date(),
    );
    if (!dates.length) {
      setMessage("Aucune de ces dates n’est à venir : rien n’a été programmé.");
      return;
    }
    setBusy(true);
    setMessage("");
    let done = 0;
    let ready = true;
    try {
      for (const date of dates) {
        const saved = await later({
          data: { ...input, at: date.at.toISOString(), origin: window.location.origin },
        });
        ready = ready && saved.jobReady;
        done++;
      }
      setPreview(null);
      setMessage(
        `${done} relance(s) programmée(s) : ${dates.map((date) => when(date.at.toISOString())).join(" ; ")}. ` +
          "Chacune ne partira qu’à ceux dont la réponse manquera encore ce jour-là ; elles s’annulent une à une dans l’historique." +
          (past ? ` ${past} date(s) déjà passée(s) laissée(s) de côté.` : "") +
          (ready ? "" : jobWarning),
      );
    } catch (e) {
      setMessage(
        `${e instanceof Error ? e.message : "Programmation impossible."} ${done} relance(s) programmée(s) avant l’arrêt.`,
      );
    } finally {
      await cache.invalidateQueries({ queryKey: ["wedding-management"] });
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
    if (problem) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await prepare({ data: { ...input, record } });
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
  /** Sends the text of the language shown to the administrator's own address. */
  async function test() {
    setBusy(true);
    setMessage("");
    try {
      const sent = await tryOut({
        data: { texts: kept, page, locale: shown, origin: window.location.origin },
      });
      setMessage(
        `Test envoyé à ${sent.to}, en ${languageWord(shown)}. Rien n’est parti aux invités.`,
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Test impossible.");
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

  // What a reader of the language shown receives, with the sentence the site adds for them.
  const words = textFor(texts, shown, main);
  const borrowed = !texts[shown]?.body.trim() && !!words.body;
  const sample =
    reach.rows.find(
      (row) => localeOf(row) === shown && (reminder || row.awaiting.names.length > 0),
    ) ?? reach.rows.find((row) => reminder || row.awaiting.names.length > 0);
  const sampleLine = sample
    ? reminder
      ? awaitingLine(shown, sample.awaiting)
      : concernsLine(shown, sample.awaiting)
    : reminder
      ? awaitingLine(shown, { self: true, answered: false, names: [], noContact: false, places: 0 })
      : "";
  const frame = mailFrame(shown, page, true);
  // The name written large in each e-mail is that of the reader's group: one of them is shown here.
  const sampleGroup =
    data.groups.find((g) => g.id === sample?.groupId)?.display_name ??
    reach.rows
      .map((row) => data.groups.find((g) => g.id === row.groupId)?.display_name)
      .find(Boolean) ??
    data.groups[0]?.display_name ??
    "";
  const heading = sampleGroup || weddingOf(settings.coupleNames, shown);
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  // The e-mail exactly as it leaves, with a link that opens nothing from this preview.
  const rendered = composeMail({
    kind: audienceKind(audience),
    page,
    personal: true,
    subject: words.subject,
    body: words.body || "Votre texte apparaîtra ici.",
    locale: shown,
    link: "#",
    coupleNames: settings.coupleNames,
    title: sampleGroup,
    image: mailImageUrl(readMailImage(data.settings), origin),
    ...(sampleLine ? { missing: sampleLine } : {}),
  }).html;
  const groupsFound = data.groups.filter((g) =>
    plain(g.display_name).includes(plain(groupSearch.trim())),
  );
  const guestsFound = data.guests.filter((g) =>
    plain(`${g.name} ${groupName(g.group_id)}`).includes(plain(guestSearch.trim())),
  );
  const toggle = (list: string[], id: string, on: boolean) =>
    on ? [...new Set([...list, id])] : list.filter((x) => x !== id);
  const names = (ids: string[]) => ids.map(guestName).filter(Boolean).join(", ");
  const series = seriesDates(settings.rsvpDeadline, seriesDays(seriesText), seriesTime, new Date());

  return (
    <section>
      {preset ? (
        <p className="mb-6 text-sm text-muted-foreground">{status}</p>
      ) : (
        <PageHead title="Messages" note={status} />
      )}
      <Frame framed={!preset} title="Écrire un message" icon={PenLine}>
        <form onSubmit={submit} className="message-steps">
          <Step
            number={1}
            title="Objectif"
            note="Un point de départ : il propose les destinataires, la page ouverte et un premier texte. Tout se modifie ensuite."
          >
            <div className="goal-cards" role="radiogroup" aria-label="Objectif du message">
              {messageGoals.map((name) => (
                <button
                  key={name}
                  type="button"
                  role="radio"
                  aria-checked={goal === name}
                  className="goal-card"
                  onClick={() => chooseGoal(name)}
                >
                  <strong>{goalNames[name].title}</strong>
                  <span>{goalNames[name].note}</span>
                </button>
              ))}
            </div>
          </Step>

          <Step
            number={2}
            title="À qui"
            note="Le message est écrit à chaque personne concernée, à son adresse ou à son numéro. Celles qui n’en ont pas donné sont nommées au chef de famille de leur groupe, qui reçoit le message pour elles."
          >
            <div className="message-filters">
              <Field label="Destinataires">
                <Choice
                  label="Destinataires"
                  value={audience.scope}
                  onChange={(v) =>
                    setAudience((old) => ({ ...old, scope: v as Audience["scope"] }))
                  }
                  options={[
                    { value: "all", label: "Tous les invités" },
                    { value: "groups", label: "Des groupes que je choisis" },
                    { value: "guests", label: "Des personnes que je choisis" },
                  ]}
                />
              </Field>
              <Field label="Réponse">
                <Choice
                  label="Réponse"
                  value={audience.reply}
                  onChange={(v) => setAudience((old) => ({ ...old, reply: v as ReplyFilter }))}
                  options={replyFilters.map((value) => ({ value, label: replyNames[value] }))}
                />
              </Field>
              <Field label="Moment">
                <Choice
                  label="Moment"
                  value={audience.event || any}
                  onChange={(v) => setAudience((old) => ({ ...old, event: v === any ? "" : v }))}
                  options={[
                    { value: any, label: "Tous les moments" },
                    ...events.map((e) => ({ value: e.id, label: eventName(e.id) || "Moment" })),
                  ]}
                />
              </Field>
              {audience.event && (
                <Field label="Pour ce moment">
                  <Choice
                    label="Pour ce moment"
                    value={audience.eventMode}
                    onChange={(v) =>
                      setAudience((old) => ({ ...old, eventMode: v as Audience["eventMode"] }))
                    }
                    options={[
                      { value: "attending", label: "Ont répondu oui" },
                      { value: "invited", label: "Y sont invités" },
                    ]}
                  />
                </Field>
              )}
              <Field label="Langue du groupe">
                <Choice
                  label="Langue du groupe"
                  value={audience.language || any}
                  onChange={(v) =>
                    setAudience((old) => ({
                      ...old,
                      language: v === any ? "" : (v as WeddingLocale),
                    }))
                  }
                  options={[
                    { value: any, label: "Toutes les langues" },
                    ...messageLocales.map((value) => ({ value, label: tabNames[value] })),
                  ]}
                />
              </Field>
            </div>
            {audience.scope === "groups" && (
              <div className="message-pick">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Input
                    className="max-w-xs"
                    aria-label="Rechercher un groupe"
                    placeholder="Rechercher un groupe"
                    value={groupSearch}
                    onChange={(e) => setGroupSearch(e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="link"
                    className="px-0"
                    onClick={() =>
                      setAudience((old) => ({
                        ...old,
                        groups: [...new Set([...old.groups, ...groupsFound.map((g) => g.id)])],
                      }))
                    }
                  >
                    Tout cocher
                  </Button>
                  <Button
                    type="button"
                    variant="link"
                    className="px-0"
                    onClick={() => setAudience((old) => ({ ...old, groups: [] }))}
                  >
                    Tout décocher
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    {audience.groups.length} coché(s)
                  </span>
                </div>
                <ul className="message-pick-list" aria-label="Groupes">
                  {groupsFound.map((g) => (
                    <li key={g.id}>
                      <label className="flex items-start gap-3 text-sm">
                        <Checkbox
                          checked={audience.groups.includes(g.id)}
                          onCheckedChange={(v) =>
                            setAudience((old) => ({
                              ...old,
                              groups: toggle(old.groups, g.id, v === true),
                            }))
                          }
                        />
                        {g.display_name}
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {audience.scope === "guests" && (
              <div className="message-pick">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Input
                    className="max-w-xs"
                    aria-label="Rechercher une personne"
                    placeholder="Rechercher une personne"
                    value={guestSearch}
                    onChange={(e) => setGuestSearch(e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="link"
                    className="px-0"
                    onClick={() => setAudience((old) => ({ ...old, guests: [] }))}
                  >
                    Tout décocher
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    {audience.guests.length} cochée(s)
                  </span>
                </div>
                <ul className="message-pick-list" aria-label="Personnes">
                  {guestsFound.map((g) => (
                    <li key={g.id}>
                      <label className="flex items-start gap-3 text-sm">
                        <Checkbox
                          checked={audience.guests.includes(g.id)}
                          onCheckedChange={(v) =>
                            setAudience((old) => ({
                              ...old,
                              guests: toggle(old.guests, g.id, v === true),
                            }))
                          }
                        />
                        <span>
                          {g.name}
                          <span className="block text-xs text-muted-foreground">
                            {groupName(g.group_id)}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="reach-box" role="status" aria-label="Personnes concernées">
              <p>
                <strong>{reach.people} personne(s) concernée(s)</strong>
                {reach.people > 0 && (
                  <>
                    {" "}
                    : {reach.direct.length} écrite(s) directement, {reach.relayed.length} via le
                    chef de famille de leur groupe, {reach.unreachable.length} injoignable(s).
                  </>
                )}
                {reach.places > 0 &&
                  ` ${reach.places} place(s) supplémentaire(s) à confirmer, dite(s) au chef de famille du groupe.`}
              </p>
              <p className="text-xs text-muted-foreground">
                {reach.rows.length} adresse(s) ou numéro(s) recevront le message par les canaux
                cochés.
                {reach.unreachable.length > 0 &&
                  " Injoignable : ni adresse ni numéro, et personne à qui écrire dans le groupe par ces canaux."}
              </p>
              {reach.people > 0 && (
                <details>
                  <summary>Voir les noms</summary>
                  {reach.direct.length > 0 && (
                    <p>
                      <span className="text-muted-foreground">Écrites directement :</span>{" "}
                      {names(reach.direct)}
                    </p>
                  )}
                  {reach.relayed.length > 0 && (
                    <p>
                      <span className="text-muted-foreground">
                        Via le chef de famille de leur groupe :
                      </span>{" "}
                      {names(reach.relayed)}
                    </p>
                  )}
                  {reach.unreachable.length > 0 && (
                    <p>
                      <span className="text-muted-foreground">Injoignables :</span>{" "}
                      {names(reach.unreachable)}
                    </p>
                  )}
                </details>
              )}
            </div>
          </Step>

          <Step
            number={3}
            title="Message"
            note="Un texte par langue : chacun reçoit celui de sa langue. Une langue laissée vide reçoit le texte de la langue principale du site."
          >
            <div className="message-write">
              <div className="grid content-start gap-5">
                <Field label="Le bouton du message ouvre">
                  <Choice
                    label="Le bouton du message ouvre"
                    value={page}
                    onChange={(v) => setPage(v as LinkPage)}
                    options={pageNames}
                  />
                </Field>
                <div role="tablist" aria-label="Langue du texte" className="message-tabs">
                  {tabs.map((locale) => (
                    <button
                      key={locale}
                      type="button"
                      role="tab"
                      aria-selected={shown === locale}
                      data-written={texts[locale]?.body.trim() ? "true" : undefined}
                      onClick={() => setTab(locale)}
                    >
                      {tabNames[locale]}
                      <span>{readers(locale)}</span>
                    </button>
                  ))}
                </div>
                <Field label={`Objet de l’e-mail, en ${languageWord(shown)}`}>
                  <Input
                    dir={localeDirection(shown)}
                    value={current.subject}
                    onChange={(e) => write({ subject: e.target.value })}
                  />
                </Field>
                <Field label={`Texte, en ${languageWord(shown)}`}>
                  <Textarea
                    className="min-h-44"
                    dir={localeDirection(shown)}
                    value={current.body}
                    onChange={(e) => write({ body: e.target.value })}
                  />
                </Field>
                <p className="text-xs text-muted-foreground">
                  {readers(shown)} destinataire(s) lisent en {languageWord(shown)}.
                  {borrowed &&
                    ` Rien n’est écrit dans cette langue : ils recevront le texte ci-contre, en ${languageWord(main)}.`}
                  {whatsappAuto &&
                    channels.includes("whatsapp") &&
                    " Sur WhatsApp, le texte part sur une seule ligne, dans le modèle approuvé, suivi du lien ; au-delà de 700 caractères il est coupé."}
                </p>
              </div>
              <div
                className="mail-preview"
                role="group"
                aria-label="Aperçu de l’e-mail"
                dir={localeDirection(shown)}
              >
                <p className="mail-preview-subject">
                  <span>Objet</span> {words.subject || "—"}
                </p>
                <Auto note="ajouté par le site : le nom du groupe de chaque destinataire">
                  <p className="mail-preview-kicker">{frame.kicker}</p>
                  {heading && <p className="mail-preview-heading">{heading}</p>}
                </Auto>
                {words.body ? (
                  words.body.split(/\n{2,}/).map((paragraph, index) => (
                    <p key={index} className="whitespace-pre-wrap">
                      {paragraph}
                    </p>
                  ))
                ) : (
                  <p className="text-muted-foreground">Votre texte apparaîtra ici.</p>
                )}
                {sampleLine && (
                  <Auto
                    note={
                      reminder
                        ? "ajouté par le site, selon ce qui manque à chacun"
                        : "ajouté par le site, pour qui reçoit au nom d’autres personnes"
                    }
                  >
                    <p>{sampleLine}</p>
                  </Auto>
                )}
                <Auto>
                  <p>
                    <span className="mail-preview-button">{frame.button}</span>
                  </p>
                  {settings.coupleNames && (
                    <p>
                      <em>{frame.signOff}</em>
                      <br />
                      {settings.coupleNames}
                    </p>
                  )}
                  <p className="mail-preview-small">{frame.note}</p>
                  <p className="mail-preview-small">{frame.footer}</p>
                </Auto>
                <details className="mail-render">
                  <summary>Voir l’e-mail tel qu’il sera reçu</summary>
                  <iframe
                    title="E-mail tel qu’il sera reçu"
                    sandbox=""
                    srcDoc={rendered}
                    className="mail-render-frame"
                  />
                  <p className="mail-preview-small">
                    L’illustration se choisit dans Réglages → Illustration des e-mails. Sur un
                    téléphone, le texte et l’illustration se suivent.
                  </p>
                </details>
              </div>
            </div>
          </Step>

          <Step number={4} title="Envoi" note="Rien ne part avant votre confirmation.">
            <div className="flex flex-wrap gap-6">
              {(["email", "whatsapp"] as const).map((c) => (
                <label key={c} className="flex items-center gap-3 text-sm">
                  <Checkbox
                    checked={channels.includes(c)}
                    onCheckedChange={(v) =>
                      setChannels((old) => (v ? [...old, c] : old.filter((x) => x !== c)))
                    }
                  />
                  {channelNames[c]}
                </label>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button disabled={busy || !!problem}>
                <Eye />
                Voir les destinataires et le message
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy || !words.body || !words.subject}
                onClick={() => void test()}
              >
                <MailCheck />
                M’envoyer un test en {languageWord(shown)}
              </Button>
              {problem && <p className="text-sm text-muted-foreground">{problem}</p>}
            </div>
          </Step>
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
            const stored = readStoredMessage(send.body);
            const sent = readSendKind(send.kind);
            return (
              <div key={send.id} className="admin-entry">
                <p className="font-medium">
                  {sendText(send, main, main).subject}{" "}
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
                <p className="mt-1 text-xs text-muted-foreground">
                  {stored
                    ? audienceSummary(stored.audience, eventName)
                    : `${send.group_ids.length} groupe(s)`}{" "}
                  · le bouton ouvre : {pageName(sent.page)}
                  {stored &&
                    ` · écrit en ${writtenLocales(stored.texts).map(languageWord).join(", ")}`}
                </p>
                {pending && (
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <p className="text-sm text-muted-foreground">
                      {send.channels.map((c) => channelNames[c] ?? c).join(" et ")} · destinataires
                      établis au moment de l’envoi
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
                  {rows.map((d) => {
                    // By hand, the administrator sends what the site would have: the text in the
                    // reader's language, then the sentence written for them.
                    const language = destinationLocale(d.channel, d.destination, places, main);
                    const awaiting = readAwaiting(
                      d.reason,
                      sent.kind === "reminder" ? "reply" : "message",
                    );
                    const line = awaiting
                      ? sent.kind === "reminder"
                        ? awaitingLine(language, awaiting)
                        : concernsLine(language, awaiting)
                      : "";
                    return (
                      <p key={d.id} className="break-all text-sm">
                        {d.channel} · {d.destination} · {statusLabels[d.status] ?? d.status}
                        {d.reason ? ` · ${d.reason}` : ""}
                        {d.channel === "whatsapp" && d.reason?.startsWith(manualWhatsApp) && (
                          <a
                            className="ms-2 inline-flex items-center gap-1 text-primary underline underline-offset-4"
                            href={whatsappLink(
                              d.destination,
                              whatsappText(
                                [sendText(send, language, main).body, line]
                                  .filter(Boolean)
                                  .join("\n\n"),
                                sent.page,
                              ),
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <MessageCircle className="size-4" />
                            Ouvrir WhatsApp
                          </a>
                        )}
                      </p>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </Panel>
      )}
      <Dialog open={!!preview} onOpenChange={(v) => !v && setPreview(null)}>
        <DialogContent className="max-h-[85svh] max-w-2xl overflow-y-auto">
          <DialogTitle>{textFor(texts, main, main).subject || "Votre message"}</DialogTitle>
          <DialogDescription>
            Rien n’est encore parti. Vérifiez le texte et les destinataires.
          </DialogDescription>
          {preview && (
            <p className="text-sm">
              {preview.reach.people} personne(s) concernée(s) : {preview.reach.direct.length}{" "}
              écrite(s) directement, {preview.reach.relayed.length} via le chef de famille de leur
              groupe, {preview.reach.unreachable.length} injoignable(s). Le bouton ouvre :{" "}
              {pageName(page)}.
            </p>
          )}
          {preview && preview.reach.unreachable.length > 0 && (
            <p className="text-sm text-muted-foreground">
              Injoignables : {preview.reach.unreachable.join(", ")}.
            </p>
          )}
          {preview &&
            messageLocales
              .filter((locale) => preview.destinations.some((d) => d.language === locale))
              .map((locale) => {
                const first = preview.destinations.find((d) => d.language === locale);
                return (
                  <details key={locale} className="message-text" open={locale === main}>
                    <summary>
                      Texte reçu en {languageWord(locale)} (
                      {preview.destinations.filter((d) => d.language === locale).length})
                    </summary>
                    <p className="font-medium" dir={localeDirection(locale)}>
                      {first?.subject}
                    </p>
                    <p className="whitespace-pre-wrap leading-6" dir={localeDirection(locale)}>
                      {first?.body}
                    </p>
                  </details>
                );
              })}
          {preview && !preview.destinations.length && (
            <p className="text-sm text-muted-foreground">
              Aucun destinataire pour cette sélection.
            </p>
          )}
          <div className="divide-y">
            {preview?.destinations.map((d) => (
              <p key={`${d.channel}-${d.destination}`} className="break-all py-3 text-sm">
                {d.channel} · {d.destination} · {languageWord(d.language)}
                {d.manual && (
                  <a
                    className="ms-2 inline-flex items-center gap-1 text-primary underline underline-offset-4"
                    href={whatsappLink(
                      d.destination,
                      whatsappText([d.body, d.line].filter(Boolean).join("\n\n")),
                    )}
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
                {d.line && (
                  <span className="block text-xs">
                    <span className="text-muted-foreground">Ajouté par le site :</span>{" "}
                    <bdi dir={localeDirection(d.language)}>{d.line}</bdi>
                  </span>
                )}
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
              {reminder ? " (seuls ceux qui n’ont toujours pas répondu sont relancés)" : ""}
              {preview && !preview.jobReady
                ? ". La tâche planifiée du projet n’est pas encore en place : sans elle, rien ne partira"
                : ""}
              .
            </p>
          </div>
          {reminder && (
            <div className="border-t pt-4" role="group" aria-label="Relances automatiques">
              <p className="text-sm font-medium">Relances automatiques</p>
              {settings.rsvpDeadline ? (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Ce message est programmé plusieurs fois avant la date limite de réponse (
                    {new Date(`${settings.rsvpDeadline}T12:00:00`).toLocaleDateString("fr-FR", {
                      dateStyle: "long",
                    })}
                    ). Chaque fois, il ne part qu’à ceux dont la réponse manque encore.
                  </p>
                  <div className="mt-3 flex flex-wrap items-end gap-3">
                    <Field label="Jours avant la date limite">
                      <Input
                        className="w-40"
                        value={seriesText}
                        onChange={(e) => setSeriesText(e.target.value)}
                        disabled={busy || !!preview?.sendingBlock}
                      />
                    </Field>
                    <Field label="Heure d’envoi">
                      <Input
                        type="time"
                        className="w-32"
                        value={seriesTime}
                        onChange={(e) => setSeriesTime(e.target.value)}
                        disabled={busy || !!preview?.sendingBlock}
                      />
                    </Field>
                    <Button
                      variant="outline"
                      disabled={busy || !series.dates.length || !!preview?.sendingBlock}
                      onClick={() => void scheduleSeries()}
                    >
                      <Repeat />
                      Programmer {series.dates.length} relance(s)
                    </Button>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {series.dates.length
                      ? `Départs : ${series.dates.map((date) => when(date.at.toISOString())).join(" ; ")}.`
                      : "Aucune de ces dates n’est à venir."}
                    {series.past > 0 &&
                      ` ${series.past} date(s) déjà passée(s) laissée(s) de côté.`}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  Indiquez la date limite de réponse dans les réglages pour programmer des relances
                  avant cette date.
                </p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
