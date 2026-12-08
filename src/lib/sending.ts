// Sending messages to guests, on the server: who a message goes to, how one
// e-mail or one WhatsApp message leaves, and how a send is carried on a few
// messages at a time. Used by the administrators' server functions (with the
// administrator's own access) and by the scheduled job and the notification
// addresses (with the server's access): the caller hands in the database client.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { groupState, guestText, missingReplies, uniqueDestinations } from "./wedding-rules";
import { readSettings, templateLanguageFor } from "./wedding-settings";
import { composeMail, mailLink, missingLine, siteOrigin, type MailKind } from "./mail";
import { recipientIdentityChanged } from "./invitation-input";
import { whatsappParam, type DeliveryChange } from "./delivery-events";
import type { WeddingLocale } from "./wedding-copy";

export type Client = SupabaseClient<Database>;
type Settings = ReturnType<typeof readSettings>;

export function checked<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
export function required<T>(value: T): NonNullable<T> {
  if (value === null || value === undefined) throw new Error("Enregistrement indisponible.");
  return value;
}
/** How many rows the database hands over in one call; a longer list is cut there without a word. */
export const pageSize = 1000;

/**
 * Reads every row of a list, one page after the other. `page` must ask for the
 * rows in a fixed order and for the range it is given.
 */
export async function allRows<T>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const part = checked(await page(from, from + pageSize - 1)) ?? [];
    rows.push(...part);
    if (part.length < pageSize) return rows;
  }
}

const locale = (value: unknown): WeddingLocale | undefined =>
  value === "fr" || value === "en" || value === "ar" || value === "ar-Latn" ? value : undefined;

export type MessageInput = {
  groups: string[];
  subject: string;
  body: string;
  channels: ("email" | "whatsapp")[];
  kind: MailKind;
};

export const manualWhatsApp = "WhatsApp : envoi à la main";
const missingPrefix = "Manque : ";

/**
 * Who a message goes to, worked out the same way for a preview, a simulation,
 * a real send and a send programmed for later.
 * status: "queued" for a message that can leave on its own, "skipped" with its reason otherwise.
 * manual: a WhatsApp number whose owner agreed, which an administrator may write to by hand.
 * whatsappAuto: WhatsApp messages leave on their own (template approved, tested and switched on).
 */
export async function messagePlan(c: Client, data: MessageInput, whatsappAuto: boolean) {
  const contacts =
    checked(await c.from("wedding_contacts").select("*").in("group_id", data.groups)) ?? [];
  const recipients =
    checked(
      await c
        .from("invitation_recipients")
        .select("sign_in_email,group_id,preferred_language,revoked_at")
        .in("group_id", data.groups)
        .is("revoked_at", null),
    ) ?? [];
  // A reminder goes only to groups that still owe an answer, and names what is missing.
  const missing = new Map<string, string>();
  if (data.kind === "reminder") {
    const [guests, eligibility, responses, slots, events] = await Promise.all([
      c.from("wedding_guests").select("id,name,group_id").in("group_id", data.groups),
      allRows((from, to) =>
        c.from("event_eligibility").select("*").order("guest_id").order("event_id").range(from, to),
      ),
      allRows((from, to) =>
        c
          .from("wedding_responses")
          .select("guest_id,event_id,attending,group_id")
          .in("group_id", data.groups)
          .order("id")
          .range(from, to),
      ),
      c.from("wedding_plus_ones").select("group_id,state,guest_id").in("group_id", data.groups),
      c.from("wedding_events").select("id,name").eq("published", true),
    ]);
    const allSlots = checked(slots) ?? [],
      allGuests = checked(guests) ?? [],
      allEvents = checked(events) ?? [];
    for (const groupId of data.groups) {
      const groupSlots = allSlots.filter((s) => s.group_id === groupId);
      const members = allGuests.filter(
        (g) =>
          g.group_id === groupId &&
          !groupSlots.some((s) => s.guest_id === g.id && s.state === "declined"),
      );
      const eligible = eligibility.filter(
        (e) =>
          members.some((g) => g.id === e.guest_id) && allEvents.some((v) => v.id === e.event_id),
      );
      const replies = responses.filter((r) => r.group_id === groupId);
      if (groupState(eligible, replies, groupSlots) === "complete") continue;
      const open = missingReplies(eligible, replies, groupSlots);
      const lines = open.unanswered.map(
        (e) =>
          `${members.find((g) => g.id === e.guest_id)?.name ?? ""} (${guestText(allEvents.find((v) => v.id === e.event_id)?.name, "fr")})`,
      );
      if (open.openSlots) lines.push(`${open.openSlots} place(s) supplémentaire(s)`);
      if (lines.length) missing.set(groupId, lines.join(", "));
    }
  }
  const awaited = (groupId: string) => `${missingPrefix}${missing.get(groupId)}`;
  type Row = {
    channel: string;
    destination: string;
    consent_at: string | null;
    opted_out: boolean;
    detail: string;
  };
  const byMail = (groups: (groupId: string) => boolean, detail: (groupId: string) => string) =>
    recipients
      .filter((r) => groups(r.group_id))
      .map((r): Row => ({
        channel: "email",
        destination: r.sign_in_email,
        consent_at: null,
        opted_out: false,
        detail: detail(r.group_id),
      }));
  let rows: Row[];
  // An invitation carries a personal link: it only ever goes to the address that signs in.
  if (data.kind === "invitation")
    rows = byMail(
      () => true,
      () => "Lien personnel ajouté à l’envoi",
    );
  // A reminder goes to that same address and, by WhatsApp, to the numbers the group gave.
  else if (data.kind === "reminder")
    rows = [
      ...byMail((groupId) => missing.has(groupId), awaited),
      ...contacts
        .filter((r) => r.channel === "whatsapp" && missing.has(r.group_id))
        .map((r) => ({ ...r, detail: awaited(r.group_id) })),
    ];
  else rows = contacts.map((r) => ({ ...r, detail: "" }));
  return uniqueDestinations(
    rows
      .filter((r) => data.channels.includes(r.channel as "email" | "whatsapp"))
      .map((r) => {
        const whatsapp = r.channel === "whatsapp";
        const blocked = r.opted_out
          ? "Désinscrit"
          : whatsapp && !r.consent_at
            ? "Accord absent"
            : "";
        const byHand = whatsapp && !blocked && !whatsappAuto;
        return {
          channel: r.channel,
          destination: r.destination,
          status: (blocked || byHand ? "skipped" : "queued") as "skipped" | "queued",
          manual: byHand,
          reason: [blocked || (byHand ? manualWhatsApp : ""), r.detail].filter(Boolean).join(" · "),
        };
      }),
  );
}

/** What stands between the settings and a real e-mail; empty when everything is ready. */
export function emailBlock(values: unknown) {
  const config = readSettings(values);
  if (!config.senderEmail) return "Indiquez l’adresse d’expédition dans les réglages d’envoi.";
  if (!config.senderVerified) return "Envoyez d’abord un e-mail de test réussi.";
  if (!config.sendingEnabled) return "L’envoi réel est désactivé dans les réglages d’envoi.";
  if (!process.env["LOVABLE_API_KEY"] || !process.env["RESEND_API_KEY"])
    return "Le service d’e-mail n’est pas connecté au projet.";
  return "";
}

/** True when the project holds what is needed to call WhatsApp at all. */
export function whatsappConnected() {
  return !!process.env["LOVABLE_API_KEY"] && !!process.env["WHATSAPP_API_KEY"];
}

/** What stands between the settings and an automatic WhatsApp message; empty when everything is ready. */
export function whatsappBlock(values: unknown) {
  const config = readSettings(values);
  if (!whatsappConnected()) return "WhatsApp n’est pas connecté au projet.";
  if (!config.whatsappTemplate)
    return "Indiquez le nom du modèle WhatsApp dans les réglages d’envoi.";
  if (!config.whatsappVerified) return "Envoyez d’abord un message WhatsApp de test réussi.";
  if (!config.whatsappEnabled) return "L’envoi WhatsApp automatique est désactivé.";
  return "";
}

/** Which outside services the project is wired to, as yes or no: never the secrets themselves. */
export function sendingStatus() {
  const has = (name: string) => !!process.env[name];
  return {
    mailTracking: has("RESEND_WEBHOOK_SECRET"),
    whatsapp: whatsappConnected(),
    // Lovable signs what it passes on with the connection's key: with it, every notification is checked.
    whatsappTracking: has("WHATSAPP_API_KEY"),
    // The platform's scheduler does not call this project: only the site's own scheduler, with its own key, does.
    job: (process.env["SENDS_JOB_KEY"] ?? "").length >= 32,
  };
}

/**
 * unreachable: the request never got to the service (the network in front of it
 * answered in its place), so nothing was sent and trying again later is safe.
 */
type Outcome =
  | { ok: true; id: string }
  | { ok: false; status: number; error: string; unreachable?: boolean; network?: string };

/**
 * The code of a network error answered in place of a service ("error code: 1016"
 * is the network saying it cannot find the service's address); empty otherwise.
 */
export function networkErrorCode(text: string) {
  return /^\s*error code: (\d{3,4})\s*$/.exec(text)?.[1] ?? "";
}

/** One e-mail through the mail service. A 429 means "slow down": the caller keeps the message for later. */
export async function deliverEmail(mail: {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<Outcome> {
  const key = process.env["LOVABLE_API_KEY"],
    connection = process.env["RESEND_API_KEY"];
  if (!key || !connection)
    return { ok: false, status: 0, error: "Le service d’e-mail n’est pas connecté au projet." };
  try {
    const post = () =>
      fetch("https://connector-gateway.lovable.dev/resend/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
          "X-Connection-Api-Key": connection,
        },
        body: JSON.stringify({
          from: mail.from,
          to: [mail.to],
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
        }),
      });
    let result = await post();
    let text = await result.text();
    // The network did not find the service: nothing was sent, so one more try is safe.
    if (networkErrorCode(text)) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      result = await post();
      text = await result.text();
    }
    if (!result.ok) {
      console.error(`Resend [${result.status}]: ${text}`);
      const network = networkErrorCode(text);
      return network
        ? {
            ok: false,
            status: result.status,
            unreachable: true,
            network,
            error: `Service d’e-mail injoignable (erreur réseau ${network})`,
          }
        : {
            ok: false,
            status: result.status,
            error: `Refusé par le service d’e-mail (${result.status}) : ${text.slice(0, 300)}`,
          };
    }
    let id = "";
    try {
      const parsed: unknown = JSON.parse(text);
      if (parsed && typeof parsed === "object" && typeof Reflect.get(parsed, "id") === "string")
        id = Reflect.get(parsed, "id") as string;
    } catch {
      /* an answer without an identifier is still an accepted e-mail */
    }
    return { ok: true, id };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error: error instanceof Error ? error.message : "Service d’e-mail injoignable.",
    };
  }
}

/**
 * One WhatsApp message through the connected WhatsApp Business account, written with the approved template:
 * its first variable is the text, its second the link to the site.
 */
export async function deliverWhatsApp(message: {
  to: string;
  template: string;
  language: string;
  text: string;
  link: string;
}): Promise<Outcome> {
  const key = process.env["LOVABLE_API_KEY"],
    connection = process.env["WHATSAPP_API_KEY"];
  if (!key || !connection)
    return { ok: false, status: 0, error: "WhatsApp n’est pas connecté au projet." };
  if (!message.template || !message.language)
    return { ok: false, status: 0, error: "Modèle WhatsApp ou langue du modèle manquant." };
  try {
    // The connector adds the connected number itself: the address names no sender.
    const result = await fetch("https://connector-gateway.lovable.dev/whatsapp/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
        "X-Connection-Api-Key": connection,
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        // Digits only, country code included, without "+".
        to: message.to.replace(/\D/g, ""),
        type: "template",
        template: {
          name: message.template,
          language: { code: message.language },
          components: [
            {
              type: "body",
              parameters: [
                { type: "text", text: whatsappParam(message.text) },
                { type: "text", text: message.link },
              ],
            },
          ],
        },
      }),
    });
    const text = await result.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      /* read below as an answer without content */
    }
    const read = (value: unknown, key: string): unknown =>
      value && typeof value === "object" ? Reflect.get(value, key) : undefined;
    if (!result.ok) {
      const error = read(parsed, "error");
      const code = read(error, "code");
      const details = read(read(error, "error_data"), "details");
      console.error(`WhatsApp [${result.status}]: ${text}`);
      return {
        ok: false,
        // 130429: Meta asks to slow down, like a 429.
        status: code === 130429 ? 429 : result.status,
        error: `Refusé par WhatsApp (${typeof code === "number" ? `code ${code}` : result.status}) : ${[
          read(error, "message"),
          details,
        ]
          .filter((part) => typeof part === "string")
          .join(" · ")
          .slice(0, 300)}`,
      };
    }
    const first = read(parsed, "messages");
    const id = Array.isArray(first) ? read(first[0], "id") : undefined;
    return { ok: true, id: typeof id === "string" ? id : "" };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error: error instanceof Error ? error.message : "WhatsApp injoignable.",
    };
  }
}

export const senderLine = (config: Settings) =>
  `${config.senderName || config.coupleNames.replace(/[<>"\r\n]/g, "") || "Mariage"} <${config.senderEmail}>`;

/**
 * The sign-in account behind a recipient's address, created the first time it is needed.
 * An account that no longer carries the recipient's address is refused: the address was
 * changed, and the recipient must be saved again before anything is issued.
 */
export async function recipientAccount(recipient: {
  user_id: string | null;
  sign_in_email: string;
}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (recipient.user_id) {
    const account = await supabaseAdmin.auth.admin.getUserById(recipient.user_id);
    if (
      account.error ||
      !account.data.user ||
      recipientIdentityChanged(account.data.user.email ?? "", recipient.sign_in_email)
    )
      throw new Error("L’adresse de cet accès a changé. Enregistrez à nouveau le destinataire.");
    return recipient.user_id;
  }
  const created = await supabaseAdmin.auth.admin.createUser({
    email: recipient.sign_in_email,
    email_confirm: false,
  });
  let userId = created.data.user?.id ?? null;
  // The address may already have an account from an earlier invitation: find it.
  for (let page = 1; !userId; page++) {
    const accounts = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 100 });
    if (accounts.error) throw new Error("Impossible de préparer cet accès.");
    userId =
      accounts.data.users.find(
        (user) => user.email?.toLowerCase() === recipient.sign_in_email.toLowerCase(),
      )?.id ?? null;
    if (accounts.data.users.length < 100) break;
  }
  if (!userId) throw new Error("Impossible de préparer cet accès.");
  return userId;
}

/**
 * Gives a recipient a new personal link. The link issued before stops working, and
 * sessions opened with it are closed: there is only ever one valid link per recipient.
 */
export async function issuePersonalToken(client: Client, recipientId: string) {
  const recipient = required(
    checked(await client.from("invitation_recipients").select("*").eq("id", recipientId).single()),
  );
  const userId = await recipientAccount(recipient);
  const hex = (bytes: Uint8Array) =>
    Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const hash = hex(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))),
  );
  checked(
    await client
      .from("invitation_recipients")
      .update({
        user_id: userId,
        token_hash: hash,
        revoked_at: null,
        access_valid_after: new Date(Math.ceil(Date.now() / 1000) * 1000).toISOString(),
      })
      .eq("id", recipientId),
  );
  return token;
}

/** How many messages one call sends at most, to stay well within the time a call may take. */
export const sendBatch = 5;

/**
 * Sends the next few waiting messages of a send and says how many remain.
 * Called again and again, by the administrators' page or by the scheduled job,
 * so a long list never runs into a time limit and a send that was interrupted
 * is taken up where it stopped.
 */
export async function processSend(c: Client, sendId: string, origin: string, limit = sendBatch) {
  const settings = required(
    checked(await c.from("wedding_settings").select("values").single()),
  ).values;
  const config = readSettings(settings);
  const send = required(
    checked(await c.from("wedding_sends").select("*").eq("id", sendId).single()),
  );
  if (send.dry_run) throw new Error("Ce message est une simulation.");
  const blocks = { email: emailBlock(settings), whatsapp: whatsappBlock(settings) };
  // Only the channels that can really send are worked on; the others keep waiting.
  const open = (["email", "whatsapp"] as const).filter((channel) => !blocks[channel]);
  const left = async (channels: readonly string[]) => {
    if (!channels.length) return 0;
    const count = await c
      .from("wedding_deliveries")
      .select("id", { count: "exact", head: true })
      .eq("send_id", send.id)
      .eq("status", "queued")
      .in("channel", channels);
    if (count.error) throw new Error("Impossible de lire ce qui reste à envoyer.");
    return count.count ?? 0;
  };
  const closed = (["email", "whatsapp"] as const).filter((channel) => blocks[channel]);
  const held = await left(closed);
  // Why some messages keep waiting, when a channel is not ready to send.
  const blocked = held ? (closed.map((channel) => blocks[channel]).find(Boolean) ?? "") : "";
  if (!open.length) {
    if (held) throw new Error(blocked);
    return { sent: 0, failed: 0, slowed: false, remaining: 0, blocked: "" };
  }
  const kind = send.kind as MailKind;
  const waiting =
    checked(
      await c
        .from("wedding_deliveries")
        .select("*")
        .eq("send_id", send.id)
        .eq("status", "queued")
        .in("channel", open)
        .limit(limit),
    ) ?? [];
  // Read once for the whole batch: the groups, their sign-in addresses and their contacts.
  const none = !waiting.length;
  const groups = none
    ? []
    : (checked(
        await c.from("invitation_groups").select("id,preferred_language").in("id", send.group_ids),
      ) ?? []);
  const recipients = none
    ? []
    : (checked(
        await c
          .from("invitation_recipients")
          .select("id,group_id,preferred_language,sign_in_email")
          .in("group_id", send.group_ids)
          .is("revoked_at", null),
      ) ?? []);
  const contacts = none
    ? []
    : (checked(
        await c
          .from("wedding_contacts")
          .select("group_id,channel,destination,consent_at,opted_out")
          .in("group_id", send.group_ids),
      ) ?? []);
  let sent = 0,
    failed = 0,
    slowed = false;
  for (const delivery of waiting) {
    // Each message is taken out of the queue before it is sent, so that two pages sending at once,
    // the scheduled job, or a send cut short, can never make the same message leave twice on its
    // own. If the send is cut short here, the message shows as failed and an administrator decides
    // whether to retry.
    const claimed =
      checked(
        await c
          .from("wedding_deliveries")
          .update({ status: "failed", reason: "Envoi interrompu avant confirmation" })
          .eq("id", delivery.id)
          .eq("status", "queued")
          .select("id"),
      ) ?? [];
    if (!claimed.length) continue;
    const whatsapp = delivery.channel === "whatsapp";
    // The person behind the address or the number: their language, and for an invitation their personal link.
    const recipient = whatsapp
      ? undefined
      : recipients.find((r) => r.sign_in_email === delivery.destination);
    const contact = contacts.find(
      (r) => r.channel === delivery.channel && r.destination === delivery.destination,
    );
    const group = groups.find((g) => g.id === (recipient?.group_id ?? contact?.group_id));
    const language =
      locale(recipient?.preferred_language) ??
      locale(group?.preferred_language) ??
      config.defaultLanguage;
    const reason = delivery.reason ?? "";
    const at = reason.indexOf(missingPrefix);
    const missing = kind === "reminder" && at >= 0 ? reason.slice(at + missingPrefix.length) : "";
    // Someone who withdrew their agreement since the message was prepared receives nothing.
    // (An invitation or a reminder by e-mail goes to the sign-in address, which is not a contact.)
    const personalMail = !whatsapp && (kind === "invitation" || kind === "reminder");
    const withdrawn = personalMail
      ? ""
      : contact?.opted_out
        ? "Désinscrit"
        : whatsapp && !contact?.consent_at
          ? "Accord absent"
          : "";
    if (withdrawn) {
      checked(
        await c
          .from("wedding_deliveries")
          .update({ status: "skipped", reason: withdrawn })
          .eq("id", delivery.id),
      );
      continue;
    }
    let outcome: Outcome;
    try {
      if (whatsapp) {
        outcome = await deliverWhatsApp({
          to: delivery.destination,
          template: config.whatsappTemplate,
          language: templateLanguageFor(config, language),
          text: missing ? `${send.body} ${missingLine(language, missing)}` : send.body,
          // A number is not an identity: a WhatsApp message never carries a personal link.
          link: mailLink(kind === "invitation" ? "announcement" : kind, origin),
        });
      } else {
        if (kind === "invitation" && !recipient)
          throw new Error("Destinataire introuvable ou accès révoqué.");
        const token =
          kind === "invitation" && recipient
            ? await issuePersonalToken(c, recipient.id)
            : undefined;
        const mail = composeMail({
          kind,
          subject: send.subject,
          body: send.body,
          locale: language,
          link: mailLink(kind, origin, token),
          coupleNames: config.coupleNames,
          ...(missing ? { missing } : {}),
        });
        outcome = await deliverEmail({
          from: senderLine(config),
          to: delivery.destination,
          ...mail,
        });
      }
    } catch (error) {
      outcome = {
        ok: false,
        status: 0,
        error: error instanceof Error ? error.message : "Envoi impossible.",
      };
    }
    // Asked to slow down, or the service could not be reached at all: the message goes back in
    // the queue untouched, and the rest waits for the next call.
    if (!outcome.ok && (outcome.status === 429 || outcome.unreachable)) {
      slowed = true;
      checked(
        await c
          .from("wedding_deliveries")
          .update({ status: "queued", reason: delivery.reason })
          .eq("id", delivery.id),
      );
      break;
    }
    if (outcome.ok) {
      sent++;
      checked(
        await c
          .from("wedding_deliveries")
          .update({ status: "sent", provider_id: outcome.id || null, reason: null })
          .eq("id", delivery.id),
      );
    } else {
      failed++;
      checked(
        await c
          .from("wedding_deliveries")
          .update({ status: "failed", reason: outcome.error.slice(0, 500) })
          .eq("id", delivery.id),
      );
    }
    // Both services accept only a few messages per second.
    await new Promise((resolve) => setTimeout(resolve, 600));
  }
  return { sent, failed, slowed, remaining: await left(open), blocked };
}

/** Shown in the history when a programmed message found nobody to write to. */
export const nobodyReason = "Personne à qui écrire à la date prévue";

/**
 * What the scheduled job does on each run: messages programmed for a time that
 * has come get their recipients, worked out now and not when they were written,
 * then every send with messages still waiting moves forward by a few messages.
 */
export async function runDueSends(c: Client, requestOrigin: string, limit = sendBatch) {
  const settings = required(
    checked(await c.from("wedding_settings").select("values").single()),
  ).values;
  const origin = siteOrigin(readSettings(settings).siteOrigin) || siteOrigin(requestOrigin);
  if (!origin) throw new Error("Adresse du site inconnue.");
  const due =
    checked(
      await c
        .from("wedding_sends")
        .select("*")
        .eq("dry_run", false)
        .not("scheduled_at", "is", null)
        .lte("scheduled_at", new Date().toISOString())
        .order("scheduled_at")
        .limit(20),
    ) ?? [];
  let planned = 0;
  for (const send of due) {
    const started = async () =>
      (
        checked(await c.from("wedding_deliveries").select("id").eq("send_id", send.id).limit(1)) ??
        []
      ).length > 0;
    if (!(await started())) {
      const destinations = await messagePlan(
        c,
        {
          groups: send.group_ids,
          subject: send.subject,
          body: send.body,
          channels: send.channels.filter(
            (channel): channel is "email" | "whatsapp" =>
              channel === "email" || channel === "whatsapp",
          ),
          kind: send.kind as MailKind,
        },
        !whatsappBlock(settings),
      );
      const rows = destinations.length
        ? destinations.map((d) => ({
            channel: d.channel,
            destination: d.destination,
            reason: d.reason,
            status: d.status,
            send_id: send.id,
          }))
        : [
            {
              channel: "email",
              destination: "—",
              reason: nobodyReason,
              status: "skipped" as const,
              send_id: send.id,
            },
          ];
      // Two runs at the same moment cannot both write the list: the second is refused as a duplicate.
      const written = await c.from("wedding_deliveries").insert(rows);
      if (!written.error) planned++;
      // Not written, and not by another run either: left as it is, to be tried again on the next run.
      else if (!(await started())) continue;
    }
    // Its recipients are now fixed: it stops being a programmed message, so no later run can
    // work them out a second time and write to people who were not concerned on the day.
    checked(await c.from("wedding_sends").update({ scheduled_at: null }).eq("id", send.id));
  }
  const waiting =
    checked(
      await c.from("wedding_deliveries").select("send_id").eq("status", "queued").limit(500),
    ) ?? [];
  let sent = 0,
    failed = 0,
    remaining = 0,
    room = limit;
  for (const sendId of [...new Set(waiting.map((d) => d.send_id))]) {
    if (room <= 0) {
      remaining += waiting.filter((d) => d.send_id === sendId).length;
      continue;
    }
    try {
      const step = await processSend(c, sendId, origin, room);
      sent += step.sent;
      failed += step.failed;
      remaining += step.remaining;
      room -= step.sent + step.failed;
      if (step.slowed) room = 0;
    } catch (error) {
      // A send held back by the settings waits; the others still move forward.
      console.error(`Send ${sendId}: ${error instanceof Error ? error.message : "held back"}`);
    }
  }
  return { planned, sent, failed, remaining };
}

/** Writes down what a notification says about one message already sent. */
export async function recordDeliveryChange(
  c: Client,
  channel: "email" | "whatsapp",
  change: DeliveryChange,
) {
  const updated = checked(
    await c
      .from("wedding_deliveries")
      .update({ status: change.status, reason: change.reason })
      .eq("channel", channel)
      .eq("provider_id", change.providerId)
      .in("status", change.from)
      .select("id"),
  );
  return updated?.length ?? 0;
}

/** Someone answered STOP on WhatsApp: their number receives nothing more. */
export async function recordWhatsAppStops(c: Client, numbers: string[]) {
  if (!numbers.length) return 0;
  const contacts =
    checked(
      await c
        .from("wedding_contacts")
        .select("id,destination")
        .eq("channel", "whatsapp")
        .eq("opted_out", false),
    ) ?? [];
  const ids = contacts
    .filter((contact) => numbers.includes(contact.destination.replace(/\D/g, "")))
    .map((contact) => contact.id);
  if (ids.length)
    checked(await c.from("wedding_contacts").update({ opted_out: true }).in("id", ids));
  return ids.length;
}
