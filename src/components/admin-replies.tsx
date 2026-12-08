import { useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Choice } from "./wedding-fields";
import { MessageManager } from "./admin-messages";
import { ReplyStats } from "./admin-stats";
import { groupState, guestText, missingReplies } from "@/lib/wedding-rules";
import { readSettings } from "@/lib/wedding-settings";
import { readProgramme } from "@/lib/programme";
import type { ManagementData } from "@/lib/wedding.functions";

const stateLabels = { complete: "Complet", partial: "Partiel", outstanding: "Sans réponse" };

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
    const missing = open.unanswered.map(
      (e) => `${guestName(e.guest_id)} (${eventName(e.event_id)})`,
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
    const attending = replies.filter((r) => r.attending === true);
    const meals = new Map<string, number>();
    for (const r of attending) {
      const meal = r.meal || "Non précisé";
      meals.set(meal, (meals.get(meal) ?? 0) + 1);
    }
    return {
      id: event.id,
      name: guestText(event.name, "fr"),
      invited: invited.length,
      attending: attending.length,
      absent: replies.filter((r) => r.attending === false).length,
      meals: [...meals.entries()].sort((a, b) => b[1] - a[1]),
      dietary: attending.filter((r) => r.dietary),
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

  return (
    <section>
      <div className="mb-8 flex flex-wrap justify-between gap-4">
        <h2 className="font-display text-3xl">Les réponses</h2>
        <div className="flex flex-wrap items-center gap-3">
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
        </div>
      </div>
      <ReplyStats data={data} />
      <h3 className="mb-4 font-display text-2xl">Par groupe</h3>
      <div className="mb-8 grid grid-cols-3 gap-4 border-b pb-7">
        {Object.entries(stateLabels).map(([key, label]) => (
          <div key={key}>
            <p className="font-display text-4xl">{groups.filter((g) => g.status === key).length}</p>
            <p className="mt-1 text-sm text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>
      <div className="mb-10 grid gap-8 md:grid-cols-2">
        {events.map((event) => (
          <article key={event.id} className="border-b pb-7">
            <h3 className="font-display text-2xl">{event.name}</h3>
            <p className="mt-2 text-sm">
              {event.attending} présent(s) · {event.absent} absent(s) ·{" "}
              {event.invited - event.attending - event.absent} sans réponse · {event.invited}{" "}
              invité(s)
            </p>
            {!!event.meals.length && (
              <p className="mt-3 text-sm text-muted-foreground">
                Repas : {event.meals.map(([meal, count]) => `${meal} × ${count}`).join(" · ")}
              </p>
            )}
            {!!event.dietary.length && (
              <ul className="mt-3 space-y-1 text-sm">
                {event.dietary.map((r) => (
                  <li key={r.id}>
                    {guestName(r.guest_id)} : <span className="text-destructive">{r.dietary}</span>
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </div>
      {(dishes.size > 0 || unchosen > 0) && (
        <>
          <h3 className="mb-4 font-display text-2xl">Choix des plats</h3>
          <div className="mb-10 grid grid-cols-2 gap-x-4 gap-y-6 border-b pb-7 sm:grid-cols-4">
            {[...dishes.entries()].map(([meal, count]) => (
              <div key={meal}>
                <p className="font-display text-4xl">{count}</p>
                <p className="mt-1 text-sm text-muted-foreground">{meal}</p>
              </div>
            ))}
            {unchosen > 0 && (
              <div>
                <p className="font-display text-4xl">{unchosen}</p>
                <p className="mt-1 text-sm text-muted-foreground">Plat non précisé</p>
              </div>
            )}
          </div>
        </>
      )}
      {shown.map((g) => (
        <div key={g.id} className="border-b py-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p>{g.display_name}</p>
            <div className="flex items-center gap-3">
              <span className="text-xs text-muted-foreground">{stateLabels[g.status]}</span>
              <Button variant="outline" onClick={() => preview(g.id)}>
                Répondre pour ce groupe
              </Button>
            </div>
          </div>
          <ul className="mt-4 space-y-2 text-sm">
            {g.responses.map((r) => (
              <li key={r.id}>
                {guestName(r.guest_id)} · {eventName(r.event_id)} ·{" "}
                {r.attending ? "Présent" : "Absent"}
                {r.meal ? ` · ${r.meal}` : ""}
                {r.dietary && <span className="ml-3 text-destructive">{r.dietary}</span>}
              </li>
            ))}
          </ul>
          {g.note && (
            <blockquote className="mt-3 border-l-2 border-stationery-gold pl-4 text-sm italic">
              <span className="not-italic text-muted-foreground">Message aux mariés : </span>
              {g.note}
            </blockquote>
          )}
          {!!g.missing.length && (
            <p className="mt-3 text-sm text-muted-foreground">Manque : {g.missing.join(", ")}</p>
          )}
        </div>
      ))}
      <h3 className="mb-4 mt-12 font-display text-2xl">Chansons promises</h3>
      {!ranked.length && (
        <p className="text-sm text-muted-foreground">Aucune chanson pour le moment.</p>
      )}
      <ol className="divide-y">
        {ranked.map((song) => (
          <li
            key={`${song.title}-${song.artist}-${song.url}`}
            className="flex justify-between gap-4 py-3 text-sm"
          >
            <span>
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
              {song.artist ? ` · ${song.artist}` : ""}
            </span>
            <span className="text-muted-foreground">× {song.count}</span>
          </li>
        ))}
      </ol>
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
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h2 className="font-display text-3xl">Journal des modifications</h2>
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
      </div>
      <div className="divide-y">
        {data.audit
          .filter((entry) => type === "all" || entry.record_type === type)
          .map((entry) => {
            const action = !entry.old_value
              ? "ajout"
              : !entry.new_value
                ? "suppression"
                : "modification";
            return (
              <article key={entry.id} className="py-5 text-sm">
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
                      {change.key} : {shown(change.before)} → {shown(change.after)}
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
      </div>
      {!data.audit.length && (
        <p className="text-sm text-muted-foreground">Aucune modification pour le moment.</p>
      )}
    </section>
  );
}
