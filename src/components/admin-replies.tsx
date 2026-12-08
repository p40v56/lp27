import { useState } from "react";
import {
  CalendarDays,
  ClipboardList,
  History,
  Music,
  Send,
  Users,
  UtensilsCrossed,
  Wheat,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Choice } from "./wedding-fields";
import { MessageManager } from "./admin-messages";
import { ReplyStats } from "./admin-stats";
import { Badge, PageHead, Panel } from "./admin-panel";
import { groupState, guestText, missingReplies } from "@/lib/wedding-rules";
import { readSettings } from "@/lib/wedding-settings";
import { readProgramme } from "@/lib/programme";
import type { ManagementData } from "@/lib/wedding.functions";

const stateLabels = { complete: "Complet", partial: "Partiel", outstanding: "Sans réponse" };
const stateTones = { complete: "done", partial: "partial", outstanding: "waiting" } as const;

/**
 * A dish as the list shows it: its name, then the rest of its menu line. The
 * name is what stands before the first line break or the first comma.
 */
export function dishLines(meal: string): [string, string] {
  const cut = /\n|,/.exec(meal);
  if (!cut) return [meal.trim(), ""];
  return [meal.slice(0, cut.index).trim(), meal.slice(cut.index + 1).trim()];
}

/** Guests who count: named guests, plus additional places that were registered. */
function activeGuests(data: ManagementData) {
  return data.guests.filter(
    (g) =>
      !g.is_plus_one || data.slots.some((s) => s.guest_id === g.id && s.state === "registered"),
  );
}

export function ReplyDashboard({
  data,
  preview,
}: {
  data: ManagementData;
  preview: (id: string) => void;
}) {
  const [filter, setFilter] = useState("all");
  const [chasing, setChasing] = useState(false);
  const guests = activeGuests(data);
  const eventName = (id: string) => guestText(data.events.find((e) => e.id === id)?.name, "fr");
  const guestName = (id: string) => data.guests.find((g) => g.id === id)?.name ?? "";
  // Only the moments that ask for a reply count; one no longer asked is not "missing".
  const live = data.events.filter((e) => e.published);
  const groups = data.groups.map((g) => {
    const members = guests.filter((x) => x.group_id === g.id);
    const eligible = data.eligibility.filter(
      (e) => members.some((x) => x.id === e.guest_id) && live.some((v) => v.id === e.event_id),
    );
    const note = data.groupMessages.find((m) => m.groupId === g.id)?.text ?? "";
    const responses = data.responses.filter((r) => r.group_id === g.id);
    const slots = data.slots.filter((s) => s.group_id === g.id);
    const open = missingReplies(eligible, responses, slots);
    // One entry per person: their name alone when every moment is owed, else the moments owed.
    const owed = new Map<string, string[]>();
    for (const e of open.unanswered)
      owed.set(e.guest_id, [...(owed.get(e.guest_id) ?? []), eventName(e.event_id)]);
    const missing = [...owed.entries()].map(([guestId, moments]) =>
      moments.length === eligible.filter((e) => e.guest_id === guestId).length
        ? guestName(guestId)
        : `${guestName(guestId)} (${moments.join(", ")})`,
    );
    if (open.openSlots) missing.push(`${open.openSlots} place(s) supplémentaire(s)`);
    // People, not replies: someone who owes two answers is one person to write to.
    const awaited = new Set(open.unanswered.map((e) => e.guest_id)).size + open.openSlots;
    return {
      ...g,
      status: groupState(eligible, responses, slots),
      responses,
      missing,
      awaited,
      note,
    };
  });
  const shown = groups.filter((g) => filter === "all" || g.status === filter);
  const toChase = shown.filter((g) => g.status !== "complete");
  const peopleToChase = toChase.reduce((sum, g) => sum + g.awaited, 0);

  // Every dish offered, with how many people coming chose it; a dish nobody chose still shows.
  const noDish = new Set(
    readProgramme(data.settings)
      .filter((m) => m.rsvp && !m.meal && m.eventId)
      .map((m) => m.eventId),
  );
  const dishes = new Map<string, number>(
    readSettings(data.settings).mealOptions.map((meal) => [meal, 0]),
  );
  let unchosen = 0;
  for (const r of data.responses) {
    if (r.attending !== true || noDish.has(r.event_id)) continue;
    if (!live.some((v) => v.id === r.event_id) || !guests.some((g) => g.id === r.guest_id))
      continue;
    if (r.meal) dishes.set(r.meal, (dishes.get(r.meal) ?? 0) + 1);
    else unchosen++;
  }

  const events = live.map((event) => {
    const invited = data.eligibility.filter(
      (e) => e.event_id === event.id && guests.some((g) => g.id === e.guest_id),
    );
    const replies = data.responses.filter(
      (r) => r.event_id === event.id && invited.some((e) => e.guest_id === r.guest_id),
    );
    return {
      id: event.id,
      name: guestText(event.name, "fr"),
      invited: invited.length,
      attending: replies.filter((r) => r.attending === true).length,
      absent: replies.filter((r) => r.attending === false).length,
    };
  });

  const songs = new Map<string, { title: string; artist: string; url: string; count: number }>();
  for (const s of data.songs) {
    const key = s.track_id ?? `${s.title.toLowerCase()}|${s.artist.toLowerCase()}`;
    const current = songs.get(key);
    songs.set(key, {
      title: s.title,
      artist: s.artist,
      url: s.track_url ?? "",
      count: (current?.count ?? 0) + 1,
    });
  }
  const ranked = [...songs.values()].sort(
    (a, b) => b.count - a.count || a.title.localeCompare(b.title),
  );

  // What each person answered, moment by moment, on one line; their needs are said once.
  const people = (responses: (typeof groups)[number]["responses"]) => {
    const byGuest = new Map<string, typeof responses>();
    for (const r of responses) byGuest.set(r.guest_id, [...(byGuest.get(r.guest_id) ?? []), r]);
    return [...byGuest.entries()].map(([guestId, replies]) => ({
      id: guestId,
      name: guestName(guestId),
      coming: replies.filter((r) => r.attending).map((r) => eventName(r.event_id)),
      absent: replies.filter((r) => !r.attending).map((r) => eventName(r.event_id)),
      dishes: [
        ...new Set(
          replies
            .filter((r) => r.attending && r.meal && !noDish.has(r.event_id))
            .map((r) => r.meal),
        ),
      ],
      needs: [...new Set(replies.map((r) => r.dietary).filter(Boolean))],
    }));
  };
  const needs = people(
    data.responses.filter(
      (r) => r.attending === true && !!r.dietary && guests.some((g) => g.id === r.guest_id),
    ),
  );

  return (
    <section>
      <PageHead title="Les réponses">
        <div className="w-52">
          <Choice
            label="Filtrer les réponses"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "Tous les groupes" },
              ...Object.entries(stateLabels).map(([value, label]) => ({ value, label })),
            ]}
          />
        </div>
        <Button variant="outline" disabled={!toChase.length} onClick={() => setChasing(true)}>
          <Send />
          Relancer {peopleToChase} personne(s)
        </Button>
      </PageHead>
      <ReplyStats data={data} />
      <Panel title="Avancement des groupes" icon={Users}>
        <div className="admin-figures">
          {Object.entries(stateLabels).map(([key, label]) => (
            <div key={key}>
              <p className="admin-figure-value">{groups.filter((g) => g.status === key).length}</p>
              <p className="admin-figure-label">{label}</p>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Présences par moment" icon={CalendarDays} flush>
        {events.length ? (
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">Moment</th>
                <th scope="col">Présents</th>
                <th scope="col">Absents</th>
                <th scope="col">Sans réponse</th>
                <th scope="col">Invités</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <th scope="row">{event.name}</th>
                  <td>{event.attending}</td>
                  <td>{event.absent}</td>
                  <td>{event.invited - event.attending - event.absent}</td>
                  <td>{event.invited}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="admin-empty">
            Aucun moment du programme ne demande de réponse pour l’instant.
          </p>
        )}
      </Panel>
      {(dishes.size > 0 || unchosen > 0) && (
        <Panel title="Choix des plats" icon={UtensilsCrossed} flush>
          <ul className="admin-rows">
            {[...dishes.entries()].map(([meal, count]) => {
              const [name, detail] = dishLines(meal);
              return (
                <li key={meal}>
                  <div className="admin-row-text">
                    <p className="admin-row-name">{name}</p>
                    {detail && <p className="admin-row-detail">{detail}</p>}
                  </div>
                  <span className="admin-row-count">{count}</span>
                </li>
              );
            })}
            {unchosen > 0 && (
              <li>
                <div className="admin-row-text">
                  <p className="admin-row-name">Plat non précisé</p>
                  <p className="admin-row-detail">Présents au repas, sans plat choisi.</p>
                </div>
                <span className="admin-row-count">{unchosen}</span>
              </li>
            )}
          </ul>
        </Panel>
      )}
      {!!needs.length && (
        <Panel title="Besoins alimentaires" icon={Wheat} flush>
          <ul className="admin-rows">
            {needs.map((person) => (
              <li key={person.id}>
                <div className="admin-row-text">
                  <p className="admin-row-name">{person.name}</p>
                </div>
                <span className="text-sm text-destructive">{person.needs.join(" · ")}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel title="Détail des réponses" icon={ClipboardList} flush>
        {!shown.length && <p className="admin-empty">Aucun groupe dans cette sélection.</p>}
        {shown.map((g) => (
          <div key={g.id} className="reply-group">
            <div className="reply-group-head">
              <p className="reply-group-name">{g.display_name}</p>
              <div className="reply-group-side">
                <Badge tone={stateTones[g.status]}>{stateLabels[g.status]}</Badge>
                <Button variant="outline" onClick={() => preview(g.id)}>
                  Répondre pour ce groupe
                </Button>
              </div>
            </div>
            {!!g.responses.length && (
              <ul className="reply-group-people">
                {people(g.responses).map((person) => (
                  <li key={person.id}>
                    {[
                      person.name,
                      person.coming.length ? `Présent : ${person.coming.join(", ")}` : "",
                      person.absent.length ? `Absent : ${person.absent.join(", ")}` : "",
                      ...person.dishes.map((meal) => dishLines(meal)[0]),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    {person.needs.map((need) => (
                      <span key={need} className="ms-3 text-destructive">
                        {need}
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            )}
            {g.note && (
              <blockquote className="mt-3 border-l-2 border-stationery-gold pl-4 text-sm italic">
                <span className="not-italic text-muted-foreground">Message aux mariés : </span>
                {g.note}
              </blockquote>
            )}
            {!!g.missing.length && (
              <p className="reply-group-more">Manque : {g.missing.join(", ")}</p>
            )}
          </div>
        ))}
      </Panel>
      <Panel title="Chansons promises" icon={Music} flush>
        {!ranked.length && <p className="admin-empty">Aucune chanson pour le moment.</p>}
        <ol className="admin-rows">
          {ranked.map((song) => (
            <li key={`${song.title}-${song.artist}-${song.url}`}>
              <div className="admin-row-text">
                <p className="admin-row-name">
                  {song.url ? (
                    <a
                      href={song.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-4"
                    >
                      {song.title}
                    </a>
                  ) : (
                    song.title
                  )}
                </p>
                {song.artist && <p className="admin-row-detail">{song.artist}</p>}
              </div>
              <span className="admin-row-count">{song.count}</span>
            </li>
          ))}
        </ol>
      </Panel>
      <Dialog open={chasing} onOpenChange={setChasing}>
        <DialogContent className="max-h-[90svh] max-w-4xl overflow-y-auto">
          <DialogTitle>Relance des réponses</DialogTitle>
          <DialogDescription>
            Personnes dont la réponse manque, dans les groupes affichés. Chacune est écrite
            directement si elle a donné une adresse ou un numéro ; sinon le premier destinataire de
            son groupe est prévenu. Vérifiez les destinataires et le message avant d’envoyer.
          </DialogDescription>
          {chasing && (
            <MessageManager
              data={data}
              preset={{
                kind: "reminder",
                groups: toChase.map((g) => g.id),
                subject: "Votre réponse à notre invitation",
                body: "Bonjour,\n\nNous n’avons pas encore toutes les réponses à notre invitation. Le bouton ci-dessous ouvre directement la page pour répondre, en quelques instants.\n\nMerci !",
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

const recordLabels: Record<string, string> = {
  wedding_responses: "Réponse",
  wedding_songs: "Chanson",
  wedding_contacts: "Coordonnée",
  wedding_plus_ones: "Place supplémentaire",
  wedding_guests: "Invité",
  invitation_groups: "Groupe",
  invitation_recipients: "Destinataire",
  wedding_events: "Événement",
  wedding_settings: "Réglages",
  wedding_sections: "Autres pages",
  wedding_tables: "Table",
  wedding_seats: "Placement",
  wedding_photos: "Photo",
  wedding_sends: "Message",
  wedding_deliveries: "Envoi",
};
// What a changed column is called for the couple; one without a name here keeps its own.
const fieldLabels: Record<string, string> = {
  attending: "Présence",
  meal: "Plat",
  dietary: "Besoins alimentaires",
  corrected_name: "Nom corrigé",
  name: "Nom",
  email: "E-mail",
  whatsapp: "WhatsApp",
  display_name: "Nom du groupe",
  plus_one_slots: "Places supplémentaires",
  preferred_language: "Langue",
  sign_in_email: "Adresse de connexion",
  recipient_slot: "Numéro d’accès",
  revoked_at: "Révoqué le",
  title: "Titre",
  artist: "Artiste",
  capacity: "Places",
  published: "Publié",
  state: "État",
  status: "État",
  caption: "Légende",
  channel: "Canal",
  destination: "Coordonnée",
  consent_at: "Accord donné le",
  opted_out: "Désinscrit",
  subject: "Objet",
  body: "Texte",
  kind: "Type",
  values: "Valeurs",
};
// Technical or secret columns that add nothing to the story of a change.
const hidden = new Set([
  "id",
  "version",
  "saved_at",
  "saved_by",
  "confirmed_by",
  "token_hash",
  "user_id",
  "access_valid_after",
  "created_at",
  "uploader_id",
  "storage_path",
]);

function field(value: unknown, key: string): unknown {
  return value && typeof value === "object" && !Array.isArray(value)
    ? Reflect.get(value, key)
    : undefined;
}

function shown(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "oui" : "non";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** Every recorded change: who made it, when, and the old and new values. */
export function AuditLog({ data }: { data: ManagementData }) {
  const [type, setType] = useState("all");
  const types = [...new Set(data.audit.map((entry) => entry.record_type))];
  const who = (id: string | null) => {
    if (!id) return "Système";
    const recipient = data.recipients.find((r) => r.user_id === id);
    return recipient ? `${recipient.name} (destinataire)` : "Administrateur";
  };
  const about = (entry: ManagementData["audit"][number]) => {
    const value = entry.new_value ?? entry.old_value;
    const guest = data.guests.find(
      (g) =>
        g.id === field(value, "guest_id") ||
        (entry.record_type === "wedding_guests" && g.id === entry.record_id),
    );
    const groupId =
      field(value, "group_id") ??
      (entry.record_type === "invitation_groups" ? entry.record_id : guest?.group_id);
    const group = data.groups.find((g) => g.id === groupId);
    return [guest?.name, group?.display_name].filter(Boolean).join(" · ");
  };
  const changes = (entry: ManagementData["audit"][number]) => {
    const keys = new Set([
      ...Object.keys((entry.old_value as object | null) ?? {}),
      ...Object.keys((entry.new_value as object | null) ?? {}),
    ]);
    return [...keys]
      .filter((key) => !hidden.has(key) && !key.endsWith("_id"))
      .map((key) => ({
        key,
        before: field(entry.old_value, key),
        after: field(entry.new_value, key),
      }))
      .filter((change) => JSON.stringify(change.before) !== JSON.stringify(change.after));
  };
  return (
    <section>
      <PageHead
        title="Journal des modifications"
        note="Chaque changement enregistré : qui l’a fait, quand, et les valeurs avant et après."
      >
        <div className="w-56">
          <Choice
            label="Type de modification"
            value={type}
            onChange={setType}
            options={[
              { value: "all", label: "Tout" },
              ...types.map((value) => ({ value, label: recordLabels[value] ?? value })),
            ]}
          />
        </div>
      </PageHead>
      <Panel title="Modifications" icon={History} flush>
        {!data.audit.length && <p className="admin-empty">Aucune modification pour le moment.</p>}
        {data.audit
          .filter((entry) => type === "all" || entry.record_type === type)
          .map((entry) => {
            const action = !entry.old_value
              ? "ajout"
              : !entry.new_value
                ? "suppression"
                : "modification";
            return (
              <article key={entry.id} className="admin-entry text-sm">
                <div className="flex flex-wrap justify-between gap-3">
                  <p>
                    <span className="font-medium">
                      {recordLabels[entry.record_type] ?? entry.record_type}
                    </span>{" "}
                    · {action}
                    {about(entry) ? ` · ${about(entry)}` : ""}
                  </p>
                  <p className="text-muted-foreground">
                    {who(entry.actor_user_id)} ·{" "}
                    <time>{new Date(entry.recorded_at).toLocaleString("fr-FR")}</time>
                  </p>
                </div>
                <ul className="mt-2 space-y-1 text-muted-foreground">
                  {changes(entry).map((change) => (
                    <li key={change.key} className="break-all">
                      {fieldLabels[change.key] ?? change.key} : {shown(change.before)} →{" "}
                      {shown(change.after)}
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
      </Panel>
    </section>
  );
}
