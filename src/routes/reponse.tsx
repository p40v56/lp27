import { createFileRoute } from "@tanstack/react-router";
import { InvitationPage } from "@/components/guest-invitation";
import { siteHead } from "@/lib/site-description";
import { siteInfoOnce } from "@/lib/site.functions";

// The guest space behind the invitation card: reply, songs, programme, seating and photos.
export const Route = createFileRoute("/reponse")({
  ssr: false,
  // Before the page chosen is known, the space bears the title of the reply.
  head: async () => ({ meta: siteHead("replies", await siteInfoOnce()) }),
  component: () => <InvitationPage view="space" />,
});
