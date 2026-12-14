import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { adminCodeSenders } from "@/lib/admin-policy";
import { allRows, codeSession, deliverEmail, deliverWhatsApp, guardedCode, mayAskCode, networkErrorCode, whatsappConnected } from "@/lib/sending";
import { adminForNumber, codeTooSoon, phoneCodeBlock, phoneNumber } from "@/lib/sign-in";
import { readSettings, templateLanguageFor } from "@/lib/wedding-settings";

/**
 * True when the settings say that no second step is asked while the database still asks for
 * one. The rule lives in the database (wedding_is_admin), which reads the setting only once
 * its optional update was run: the site cannot open the door in its place, it can only say so.
 * Asked for an account already known to be an administrator, and answers one yes or no.
 */
async function secondStepSwitchedOff() {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.from("wedding_settings").select("values").maybeSingle();
    return !readSettings(data?.values).adminTwoStep;
  } catch {
    return false;
  }
}

export const adminIdentity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.from("user_roles").select("role,admin_slot").eq("user_id", context.userId).maybeSingle();
    if (error || !data || data.role !== "admin") throw new Error("Cet accès n’est pas administrateur.");
    // The database decides whether this session may read private data: with the second step
    // required it says yes only after that step, with the second step switched off it says yes at once.
    const allowed = await context.supabase.rpc("wedding_is_admin");
    const needsMfa = allowed.data !== true;
    return { slot: data.admin_slot, needsMfa, stepSwitchedOff: needsMfa && (await secondStepSwitchedOff()), email: typeof context.claims['email'] === "string" ? context.claims['email'] : "" };
  });

export const adminOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: allowed, error: roleError } = await context.supabase.rpc("wedding_is_admin");
    if (roleError || !allowed) throw new Error("Une seconde vérification est nécessaire.");
    const [groups, guests, events, settings, roles, audit, responses, slots] = await Promise.all([
      context.supabase.from("invitation_groups").select("*"),
      context.supabase.from("wedding_guests").select("*"),
      context.supabase.from("wedding_events").select("*"),
      context.supabase.from("wedding_settings").select("values").single(),
      // Only the current role is readable without using the privileged client.
      context.supabase.from("user_roles").select("admin_slot,role").eq("user_id", context.userId),
      context.supabase.from("wedding_audit_log").select("record_type,recorded_at,actor_user_id").order("recorded_at", { ascending: false }).limit(10),
      // For the headline figures: who answered, and the additional places granted.
      // Read page by page: a single call stops at a thousand answers without saying so.
      allRows((from, to) => context.supabase.from("wedding_responses").select("guest_id,event_id,attending").order("id").range(from, to)),
      context.supabase.from("wedding_plus_ones").select("state,guest_id"),
    ]);
    for (const result of [groups, guests, events, settings, roles, audit, slots]) if (result.error) throw new Error(result.error.message);
    // How many administrators there are: a number only, read past the rule that shows each their own role.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admins = await supabaseAdmin.from("user_roles").select("user_id", { count: "exact", head: true }).eq("role", "admin");
    return { adminCount: admins.error ? undefined : (admins.count ?? undefined), groups: groups.data ?? [], guests: guests.data ?? [], events: events.data ?? [], settings: settings.data?.values ?? {}, roles: roles.data ?? [], audit: audit.data ?? [], responses, slots: slots.data ?? [], services: {
      resendConnected: Boolean(process.env['RESEND_API_KEY'] && process.env['LOVABLE_API_KEY']),
      spotifyConnected: Boolean(process.env['SPOTIFY_CLIENT_ID'] && process.env['SPOTIFY_CLIENT_SECRET']),
    } };
  });

export const saveAdminEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(200), venue: z.string().trim().max(500), startsAt: z.string().datetime().nullable(), timeZone: z.string().min(1).max(80) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("wedding_is_admin");
    if (!allowed) throw new Error("Accès refusé.");
    try { new Intl.DateTimeFormat("fr", { timeZone: data.timeZone }); } catch { throw new Error("Fuseau horaire invalide."); }
    const { data: old, error: readError } = await context.supabase.from("wedding_events").select("name,venue").eq("id", data.id).single();
    if (readError) throw new Error(readError.message);
    const oldName = old.name && typeof old.name === "object" && !Array.isArray(old.name) ? old.name : {};
    const oldVenue = old.venue && typeof old.venue === "object" && !Array.isArray(old.venue) ? old.venue : {};
    const { error } = await context.supabase.from("wedding_events").update({ name: { ...oldName, fr: data.name }, venue: { ...oldVenue, fr: data.venue }, starts_at: data.startsAt, time_zone: data.timeZone }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { saved: true };
  });

// This public action sends only hosted Auth-generated codes to existing administrator accounts.
// Owner tests use Resend's restricted sender without claiming the wedding domain is verified.
// It never creates users, grants roles, or returns a code to the browser.
// What an administrator is told when a code cannot leave: which part does not answer, and the
// network's error code when there is one. Nothing private: this page is shown before sign-in.
function codeFault(part: string, detail: string | undefined) {
  console.error(`Admin code [${part}]: ${detail ?? "no answer"}`);
  const network = networkErrorCode(detail ?? "");
  return new Error(`Envoi du code impossible : ${part} ne répond pas${network ? ` (erreur réseau ${network})` : ""}. Réessayez dans quelques minutes.`);
}

export const requestAdminCode = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.union([z.object({ email: z.string().email().max(254) }), z.object({ phone: z.string().trim().min(4).max(40) })]).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const readSaved = () => supabaseAdmin.from("wedding_settings").select("values").single();
    let settings = await readSaved();
    // The network did not find the database: one more try before giving up.
    if (settings.error && networkErrorCode(settings.error.message)) settings = await readSaved();
    if (settings.error) throw codeFault("la base de données", settings.error.message);
    const config = settings.data.values && typeof settings.data.values === "object" && !Array.isArray(settings.data.values) ? settings.data.values : {};
    // Open to anyone, and each code is a message sent: requests are counted by address or number, and for the whole site.
    const asked = "phone" in data ? phoneNumber(data.phone) : data.email;
    if (asked && !(await mayAskCode(supabaseAdmin, `admin:${asked}`))) throw new Error("Trop de demandes de code. Réessayez dans une heure.");
    if ("phone" in data) {
      // By phone: the code goes on WhatsApp to the number an administrator recorded for themselves.
      const number = phoneNumber(data.phone);
      if (!number) return { status: "invalid" as const };
      const wanted = readSettings(config);
      if (phoneCodeBlock(wanted, whatsappConnected())) return { status: "setup_required" as const };
      const admins = await supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin");
      if (admins.error) throw codeFault("la base de données", admins.error.message);
      const userId = adminForNumber(number, wanted.adminPhones, (admins.data ?? []).map((role) => role.user_id));
      // The same answer whether the number is an administrator's or not.
      if (!userId) return { status: "sent" as const };
      const { data: account } = await supabaseAdmin.auth.admin.getUserById(userId);
      if (!account.user?.email || codeTooSoon(account.user.recovery_sent_at)) return { status: "sent" as const };
      const { data: link, error: linkError } = await supabaseAdmin.auth.admin.generateLink({ type: "magiclink", email: account.user.email });
      if (linkError || !link.properties?.email_otp) throw codeFault("le service de connexion", linkError?.message);
      const outcome = await deliverWhatsApp({ to: number, template: wanted.codeTemplate, language: templateLanguageFor(wanted, "fr"), code: link.properties.email_otp });
      if (!outcome.ok) {
        console.error(`Admin code [WhatsApp]: ${outcome.error}`);
        throw new Error("Envoi du code impossible : WhatsApp a refusé le message. Utilisez le code par e-mail.");
      }
      return { status: "sent" as const };
    }
    if (!process.env['RESEND_API_KEY'] || !process.env['LOVABLE_API_KEY']) return { status: "setup_required" as const };
    const { data: roles, error } = await supabaseAdmin.from("user_roles").select("user_id");
    if (error) throw codeFault("la base de données", error.message);
    let recipient: string | undefined;
    for (const role of roles ?? []) {
      const { data: account } = await supabaseAdmin.auth.admin.getUserById(role.user_id);
      if (account.user?.email?.toLowerCase() === data.email.toLowerCase()) recipient = account.user.email;
    }
    if (!recipient) return { status: "sent" as const };
    const { data: link, error: linkError } = await supabaseAdmin.auth.admin.generateLink({ type: "magiclink", email: recipient });
    if (linkError || !link.properties?.email_otp) throw codeFault("le service de connexion", linkError?.message);
    const text = `Votre code de connexion : ${link.properties.email_otp}. Ne le partagez pas.`;
    let refusal = "";
    // Tried from each allowed address in turn: a sending address that was just changed, or a
    // domain no longer verified, must never lock the administrators out.
    for (const from of adminCodeSenders(config)) {
      const outcome = await deliverEmail({ from, to: recipient, subject: "Votre code d’accès administrateur", text, html: `<p>${text}</p>` });
      if (outcome.ok) return { status: "sent" as const };
      if (outcome.unreachable) throw codeFault("le service d’e-mail", `error code: ${outcome.network ?? ""}`);
      refusal = outcome.error;
    }
    console.error(`Admin code [mail]: ${refusal}`);
    throw new Error("Envoi du code impossible : le service d’e-mail a refusé le message. Vérifiez le domaine d’expédition chez le service d’e-mail.");
  });

// The code an administrator received by phone. The browser is never told which account the number
// stands for: the code is checked here, and only that account's session comes back.
export const verifyAdminPhoneCode = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ phone: z.string().trim().min(4).max(40), code: z.string().trim().regex(/^\d{6,10}$/) }).parse(input))
  .handler(async ({ data }) => {
    const refused = new Error("Ce code est incorrect ou expiré.");
    const number = phoneNumber(data.phone);
    if (!number) throw refused;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const settings = await supabaseAdmin.from("wedding_settings").select("values").single();
    if (settings.error) throw refused;
    const wanted = readSettings(settings.data.values);
    if (phoneCodeBlock(wanted, whatsappConnected())) throw refused;
    const admins = await supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin");
    const userId = adminForNumber(number, wanted.adminPhones, (admins.data ?? []).map((role) => role.user_id));
    if (!userId) throw refused;
    const { data: account } = await supabaseAdmin.auth.admin.getUserById(userId);
    if (!account.user?.email) throw refused;
    const email = account.user.email;
    // A few wrong codes within the hour and the number waits.
    const session = await guardedCode(supabaseAdmin, `admin:${number}`, () => codeSession({ email, code: data.code, userId }));
    if (!session) throw refused;
    return session;
  });

// The number an administrator's own sign-in code may be sent to; empty removes it.
// Kept in the private settings row, under that administrator's account.
export const saveAdminPhone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ phone: z.string().trim().max(40) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("wedding_is_admin");
    if (!allowed) throw new Error("Accès refusé.");
    const number = data.phone ? phoneNumber(data.phone) : "";
    if (data.phone && !number) throw new Error("Numéro invalide : écrivez-le au format international, par exemple +33 6 12 34 56 78.");
    const current = await context.supabase.from("wedding_settings").select("values").single();
    if (current.error) throw new Error(current.error.message);
    const values = current.data.values && typeof current.data.values === "object" && !Array.isArray(current.data.values) ? current.data.values : {};
    const phones = { ...readSettings(values).adminPhones };
    if (number && Object.entries(phones).some(([id, phone]) => id !== context.userId && phone === number)) throw new Error("Ce numéro est déjà celui d’un autre administrateur.");
    if (number) phones[context.userId] = number;
    else delete phones[context.userId];
    const { error } = await context.supabase.from("wedding_settings").update({ values: { ...values, admin_phones: phones } }).eq("id", true);
    if (error) throw new Error(error.message);
    return { phone: number };
  });
