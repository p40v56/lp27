import { createFileRoute } from "@tanstack/react-router";

// Called by the project's scheduled job, with the scheduler's own key: sends the messages
// programmed for a time that has come and carries on the sends still waiting.
async function run(request: Request) {
  const [{ handleSendsJob }, { authenticateCronRequest }] = await Promise.all([
    import("@/lib/notifications"),
    import("@/integrations/supabase/cron-auth"),
  ]);
  return handleSendsJob(
    request,
    async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin,
    authenticateCronRequest,
  );
}

export const Route = createFileRoute("/api/public/jobs/sends")({
  server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } },
});
