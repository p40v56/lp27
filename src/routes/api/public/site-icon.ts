import { createFileRoute } from "@tanstack/react-router";

// The icon of the site, as a browser asks for it: no session. Only the one picture the
// administrators chose as the icon is ever served here.
export const Route = createFileRoute("/api/public/site-icon")({
  server: {
    handlers: {
      GET: async () => {
        const { handleSiteImage } = await import("@/lib/site-image");
        return handleSiteImage(
          async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin,
          "icon",
        );
      },
    },
  },
});
