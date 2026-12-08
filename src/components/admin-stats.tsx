import { replyStats } from "@/lib/wedding-rules";

type Input = Parameters<typeof replyStats>[0];

/**
 * The figures the couple follows day to day, counted in people: who is coming,
 * who has not answered yet, who is not coming. Three cards, then the two
 * totals they add up to.
 */
export function ReplyStats({ data }: { data: Input }) {
  const stats = replyStats(data);
  const share = (value: number) =>
    stats.invited ? `${Math.round((value / stats.invited) * 100)} % des personnes invitées` : "—";
  const cards = [
    { kind: "confirmed", value: stats.confirmed, label: "Présence confirmée" },
    { kind: "pending", value: stats.pending, label: "En attente" },
    { kind: "declined", value: stats.declined, label: "Présence déclinée" },
  ];
  return (
    <section aria-label="Chiffres clés" className="reply-stats">
      <div className="reply-stats-main">
        {cards.map((card) => (
          <div key={card.kind} className="reply-stat" data-kind={card.kind}>
            <p className="reply-stat-value">{card.value}</p>
            <p className="reply-stat-label">{card.label}</p>
            <p className="reply-stat-note">{share(card.value)}</p>
          </div>
        ))}
      </div>
      <div className="reply-stats-rest">
        <div className="reply-stat">
          <p className="reply-stat-value">{stats.invited}</p>
          <p className="reply-stat-label">Personnes invitées</p>
          <p className="reply-stat-note">+1 attribués compris</p>
        </div>
        <div className="reply-stat">
          <p className="reply-stat-value">{stats.received}</p>
          <p className="reply-stat-label">Réponses reçues</p>
          <p className="reply-stat-note">en personnes, pas en groupes</p>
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
