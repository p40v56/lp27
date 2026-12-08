import { createFileRoute } from "@tanstack/react-router";

// Where the WhatsApp Business connector passes on what became of each message and
// replies such as STOP. Every call is signed by Lovable and checked before use. No session.
export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  server: {
    handlers: {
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
