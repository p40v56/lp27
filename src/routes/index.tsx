import { createFileRoute } from "@tanstack/react-router";
import { PublicPostcard } from "@/components/public-postcard";
import garden from "@/assets/public-garden.asset.json";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Invitation privée | Le jardin" },
    { name: "description", content: "Un jardin à partager. Accès privé sur invitation." },
    { property: "og:title", content: "Invitation privée | Le jardin" },
    { property: "og:description", content: "Un jardin à partager. Accès privé sur invitation." },
    { property: "og:type", content: "website" },
    { property: "og:image", content: garden.url },
    { name: "twitter:image", content: garden.url },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "robots", content: "noindex, nofollow, noarchive" },
  ] }),
  component: PublicPostcard,
});
