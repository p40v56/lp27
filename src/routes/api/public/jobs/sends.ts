import { createFileRoute } from "@tanstack/react-router";

// Called by a scheduler, with a key: sends the messages programmed for a time that has come
// and carries on the sends still waiting. Two keys open it: the one chosen for the site's own
// scheduler (SENDS_JOB_KEY), and the platform's, whose value nobody can read.
async function run(request: Request) {
  const [{ handleSendsJob, carriesJobKey }, { authenticateCronRequest }] = await Promise.all([
    import("@/lib/notifications"),
    import("@/integrations/supabase/cron-auth"),
  ]);
  return handleSendsJob(
    request,
    async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin,
    async (incoming) =>
      (await carriesJobKey(incoming, process.env["SENDS_JOB_KEY"] ?? ""))
        ? null
        : authenticateCronRequest(incoming),
  );
}

export const Route = createFileRoute("/api/public/jobs/sends")({
  server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } },
});
