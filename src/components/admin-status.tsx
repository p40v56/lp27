import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity } from "lucide-react";
import { Panel, Proof } from "./admin-panel";
import { readSettings } from "@/lib/wedding-settings";
import { schedulerStatus, type ManagementData } from "@/lib/wedding.functions";

type Row = { done: boolean; yes: string; no: string };

/** A scheduler that calls every five minutes is late past this: it has stopped. */
const jobLateAfter = 20 * 60 * 1000;

/**
 * Where everything that leaves the site stands, in one place: what is wired to
 * the project, what was proved by a test, what is switched on. Each line that
 * is not done says where to act. Nothing is changed from here.
 */
export function ServiceStatus({ data }: { data: ManagementData }) {
  const settings = readSettings(data.settings);
  const wired = data.sendingStatus;
  // The key says the scheduler may call; only its last visit says that it does.
  const ask = useServerFn(schedulerStatus);
  const visit = useQuery({ queryKey: ["scheduler-status"], queryFn: () => ask(), retry: false });
  const seenAt = visit.data?.seenAt ?? null;
  const fresh = !!seenAt && Date.now() - Date.parse(seenAt) < jobLateAfter;
  const seen = seenAt
    ? new Date(seenAt).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })
    : "";
  const trigger =
    "le déclencheur est une tâche à créer dans Supabase (fichier lp27-supabase-3-envois-programmes.sql)";
  const scheduler: Row = {
    done: fresh,
    yes: `Envois programmés : le planificateur appelle le site (dernier passage le ${seen})`,
    no:
      wired?.job !== true
        ? `Envois programmés : clé du planificateur absente (secret SENDS_JOB_KEY dans Lovable) ; ${trigger}`
        : visit.isPending
          ? "Envois programmés : vérification du dernier passage du planificateur…"
          : seenAt
            ? `Envois programmés : le planificateur ne passe plus (dernier passage le ${seen}) : un message programmé ne partirait pas`
            : `Envois programmés : la clé est présente mais le planificateur n’a jamais appelé le site ; ${trigger}`,
  };
  const groups: { title: string; rows: Row[] }[] = [
    {
      title: "E-mails",
      rows: [
        {
          done: wired?.mail === true,
          yes: "Service d’e-mail relié au projet",
          no: "Service d’e-mail pas relié au projet : connecteur Resend à ajouter dans Lovable",
        },
        {
          done: !!settings.senderEmail,
          yes: `Adresse d’expédition : ${settings.senderEmail}`,
          no: "Adresse d’expédition à indiquer : Messages → Réglages Emails",
        },
        {
          done: settings.senderVerified,
          yes: "Adresse prouvée par un e-mail de test",
          no: "E-mail de test à envoyer : Messages → Réglages Emails",
        },
        {
          done: settings.sendingEnabled,
          yes: "Envoi réel des e-mails activé",
          no: "Envoi réel désactivé : les messages restent des simulations",
        },
        {
          done: settings.accessEmailEnabled,
          yes: "Les invités peuvent recevoir un code de connexion par e-mail",
          no: "Code de connexion par e-mail non autorisé pour les invités : Messages → Réglages Emails",
        },
        {
          done: wired?.mailTracking === true,
          yes: "Suivi des e-mails (reçu, rejeté) en place",
          no: "Suivi des e-mails absent : sans lui, « envoyé » ne devient jamais « reçu » (secret RESEND_WEBHOOK_SECRET)",
        },
      ],
    },
    {
      title: "WhatsApp : messages",
      rows: [
        {
          done: wired?.whatsapp === true,
          yes: "Compte WhatsApp Business relié au projet",
          no: "Compte WhatsApp Business pas relié au projet : connecteur à ajouter dans Lovable",
        },
        {
          done: !!settings.whatsappTemplate,
          yes: `Modèle des messages : ${settings.whatsappTemplate}`,
          no: "Modèle des messages à indiquer : Messages → Réglages WhatsApp",
        },
        {
          done: settings.whatsappVerified,
          yes: "Modèle prouvé par un message de test",
          no: "Aucun message de test n’est encore passé : tant que Meta le refuse, rien ne part sur WhatsApp",
        },
        {
          done: settings.whatsappEnabled,
          yes: "Envoi automatique activé",
          no: "Envoi automatique désactivé : chaque message WhatsApp s’envoie à la main, pré-rempli",
        },
      ],
    },
    {
      title: "WhatsApp : code de connexion par téléphone",
      rows: [
        {
          done: !!settings.codeTemplate,
          yes: `Modèle des codes : ${settings.codeTemplate}`,
          no: "Aucun modèle des codes : à créer chez Meta (catégorie Authentification), puis à indiquer plus bas",
        },
        {
          done: settings.codeVerified,
          yes: "Modèle des codes prouvé par un code de test",
          no: "Aucun code de test n’est encore passé",
        },
        {
          done: settings.phoneCodes,
          yes: "Code par téléphone proposé à la connexion",
          no: "Code par téléphone non proposé : la connexion se fait par e-mail ou par mot de passe",
        },
      ],
    },
    {
      title: "Autres branchements",
      rows: [
        scheduler,
        {
          done: wired?.spotify === true,
          yes: "Spotify relié au projet",
          no: "Spotify pas relié : la recherche de chansons ne répond pas",
        },
        {
          done: settings.adminTwoStep,
          yes: "Seconde vérification demandée aux administrateurs",
          no: "Seconde vérification désactivée : le code ou le mot de passe suffit aux administrateurs",
        },
      ],
    },
  ];
  const todo = groups.reduce((count, group) => count + group.rows.filter((r) => !r.done).length, 0);
  return (
    <Panel
      title="État des lieux"
      icon={Activity}
      aside={todo ? `${todo} point(s) à voir` : "Tout est en place"}
      note="Ce que le site sait de lui-même : ce qui est relié, ce qu’un test a prouvé, ce qui est activé. « Relié » veut dire que la clé du service est présente, pas que le service accepte les envois : seul un test le prouve."
    >
      <div className="status-groups">
        {groups.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <h4>{group.title}</h4>
            <ul>
              {group.rows.map((row) => (
                <li key={row.yes}>
                  <Proof {...row} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Panel>
  );
}
