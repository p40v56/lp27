import { createFileRoute } from "@tanstack/react-router";
import { InvitationPage } from "@/components/guest-invitation";

// The guest space behind the invitation card: reply, songs, programme, seating and photos.
export const Route = createFileRoute("/reponse")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Votre réponse | Invitation privée" },
      { name: "description", content: "Espace réservé aux personnes invitées." },
      { property: "og:title", content: "Votre réponse | Invitation privée" },
      { property: "og:description", content: "Espace réservé aux personnes invitées." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow, noarchive" },
    ],
  }),
  component: () => <InvitationPage view="space" />,
});
