import { createFileRoute } from "@tanstack/react-router";

// The site's thumbnail, as link previews ask for it: no session. Only the one picture the
// administrators chose as the thumbnail is ever served here.
export const Route = createFileRoute("/api/public/site-image")({
  server: {
    handlers: {
      GET: async () => {
        const { handleSiteImage } = await import("@/lib/site-image");
        return handleSiteImage(
          async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin,
        );
      },
    },
  },
});
