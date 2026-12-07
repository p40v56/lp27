import { createFileRoute } from "@tanstack/react-router";

// Where WhatsApp reports what became of each message and passes on replies such as STOP.
// GET is WhatsApp's one-time check of the address; POST is signed by WhatsApp. No session.
export const Route = createFileRoute("/api/public/hooks/whatsapp")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleWhatsAppCheck } = await import("@/lib/notifications");
        return handleWhatsAppCheck(request);
      },
      POST: async ({ request }) => {
        const { handleWhatsAppHook } = await import("@/lib/notifications");
        return handleWhatsAppHook(
          request,
          async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin,
        );
      },
    },
  },
});
