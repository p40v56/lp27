import { replyStats } from "@/lib/wedding-rules";

type Input = Parameters<typeof replyStats>[0];

/**
 * The figures the couple follows day to day, counted in people: who is coming,
 * who is not, and how many replies are still awaited.
 */
export function ReplyStats({ data }: { data: Input }) {
  const stats = replyStats(data);
  const share = (value: number) =>
    stats.invited ? `${Math.round((value / stats.invited) * 100)} %` : "—";
  return (
    <section aria-label="Chiffres clés" className="reply-stats">
      <div className="reply-stats-main">
        <div className="reply-stat" data-kind="confirmed">
          <p className="reply-stat-value">{stats.confirmed}</p>
          <p className="reply-stat-label">Invités confirmés</p>
          <p className="reply-stat-note">{share(stats.confirmed)} des personnes invitées</p>
        </div>
        <div className="reply-stat" data-kind="declined">
          <p className="reply-stat-value">{stats.declined}</p>
          <p className="reply-stat-label">Invités déclinant</p>
          <p className="reply-stat-note">{share(stats.declined)} des personnes invitées</p>
        </div>
      </div>
      <div className="reply-stats-rest">
        <div className="reply-stat">
          <p className="reply-stat-value">{stats.invited}</p>
          <p className="reply-stat-label">Invitations envoyées</p>
          <p className="reply-stat-note">personnes invitées, +1 attribués compris</p>
        </div>
        <div className="reply-stat">
          <p className="reply-stat-value">{stats.received}</p>
          <p className="reply-stat-label">Réponses reçues</p>
          <p className="reply-stat-note">en personnes, pas en groupes</p>
        </div>
        <div className="reply-stat">
          <p className="reply-stat-value">{stats.pending}</p>
          <p className="reply-stat-label">Réponses en attente</p>
          <p className="reply-stat-note">{share(stats.pending)} des personnes invitées</p>
        </div>
      </div>
      {stats.asked === 0 && (
        <p className="reply-stats-warning" role="note">
          Aucun moment du programme ne demande encore de réponse : tout le monde est en attente.
        </p>
      )}
      {stats.asked > 1 && (
        <p className="reply-stats-warning" role="note">
          Plusieurs moments demandent une réponse : une personne est confirmée dès qu’elle vient à
          l’un d’eux, et décline si elle a dit non à tous ceux auxquels elle a répondu.
        </p>
      )}
    </section>
  );
}
