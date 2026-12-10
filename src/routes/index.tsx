import { createFileRoute } from "@tanstack/react-router";
import { PublicPostcard } from "@/components/public-postcard";
import garden from "@/assets/public-garden.asset.json";
import { siteHead } from "@/lib/site-description";
import { siteInfoOnce } from "@/lib/site.functions";

export const Route = createFileRoute("/")({
  // The title, the sentence and the thumbnail are the administrators' to choose; the garden
  // stays the thumbnail of this page until they give the site one of its own.
  head: async () => ({ meta: siteHead("home", await siteInfoOnce(), garden.url) }),
  component: PublicPostcard,
});
