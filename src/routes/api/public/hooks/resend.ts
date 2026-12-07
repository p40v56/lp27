import { createFileRoute } from "@tanstack/react-router";

// Where the mail service reports what became of each e-mail. Signed by the service; no session.
export const Route = createFileRoute("/api/public/hooks/resend")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleMailHook } = await import("@/lib/notifications");
        return handleMailHook(
          request,
          async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin,
        );
      },
    },
  },
});
