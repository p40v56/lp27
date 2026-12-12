import { createFileRoute } from "@tanstack/react-router";

// The illustration of the e-mails, as a mailbox asks for it: no session. Only the one picture the
// administrators chose for the e-mails is ever served here.
export const Route = createFileRoute("/api/public/mail-image")({
  server: {
    handlers: {
      GET: async () => {
        const { handleSiteImage } = await import("@/lib/site-image");
        return handleSiteImage(
          async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin,
          "mail",
        );
      },
    },
  },
});
