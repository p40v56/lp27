// Sending messages to guests, on the server: who a message goes to, how one
// e-mail or one WhatsApp message leaves, and how a send is carried on a few
// messages at a time. Used by the administrators' server functions (with the
// administrator's own access) and by the scheduled job and the notification
// addresses (with the server's access): the caller hands in the database client.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { groupState, missingReplies, normalizeContact, uniqueDestinations } from "./wedding-rules";
import { readSettings, templateLanguageFor } from "./wedding-settings";
import {
  awaitingLine,
  awaitingPrefix,
  concernsLine,
  concernsPrefix,
  composeMail,
  mailLink,
  readAwaiting,
  readSendKind,
  siteOrigin,
  writeAwaiting,
  type LinkPage,
  type MailKind,
} from "./mail";
import { groupReferent, reminderPlan } from "./reminders";
import {
  audienceKind,
  audiencePeople,
  audienceReach,
  destinationLocale,
  readStoredMessage,
  textFor,
  type Audience,
  type MessageTexts,
} from "./message-spec";
import { recipientIdentityChanged } from "./invitation-input";
import { whatsappParam, type DeliveryChange } from "./delivery-events";
import type { WeddingLocale } from "./wedding-copy";
import {
  attemptLimits,
  groupSlug,
  linkPath,
  shortCode,
  sortTries,
  tryName,
  type AttemptKind,
} from "./short-link";
import { mailImageUrl, readMailImage } from "./site-description";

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
  value === "fr" || value === "en" || value === "ar" ? value : undefined;

export type MessageInput = {
  groups: string[];
  subject: string;
  body: string;
  channels: ("email" | "whatsapp")[];
  kind: MailKind;
  /** The page of the guest space the link opens; left out, the page of the kind. */
  page?: LinkPage | undefined;
  /**
   * Who the message is meant for, person by person. With it, `groups` is not
   * read and the kind follows the audience; without it, the message is one
   * written before audiences existed and goes the way its kind always went.
   */
  audience?: Audience | undefined;
  /** With an audience: the words in each language, to show what each reader gets. */
  texts?: MessageTexts | undefined;
};

/** The part of a delivery's note that says who it speaks of: kept when a message fails or is retried. */
export function deliveryNote(reason: string | null | undefined) {
  const text = reason ?? "";
  const at = [awaitingPrefix, concernsPrefix]
    .map((prefix) => text.indexOf(prefix))
    .filter((index) => index >= 0)
    .sort((a, b) => a - b)[0];
  return at === undefined ? "" : text.slice(at);
}

export const manualWhatsApp = "WhatsApp : envoi à la main";

/**
 * Who a message goes to, worked out the same way for a preview, a simulation,
 * a real send and a send programmed for later.
 * status: "queued" for a message that can leave on its own, "skipped" with its reason otherwise.
 * manual: a WhatsApp number whose owner agreed, which an administrator may write to by hand.
 * whatsappAuto: WhatsApp messages leave on their own (template approved, tested and switched on).
 */
export async function messagePlan(c: Client, data: MessageInput, whatsappAuto: boolean) {
  if (data.audience) return (await audiencePlan(c, data, data.audience, whatsappAuto)).destinations;
  const contacts =
    checked(await c.from("wedding_contacts").select("*").in("group_id", data.groups)) ?? [];
  const recipients =
    checked(
      await c
        .from("invitation_recipients")
        .select("name,sign_in_email,group_id,preferred_language,recipient_slot,revoked_at")
        .in("group_id", data.groups)
        .is("revoked_at", null),
    ) ?? [];
  type Row = {
    channel: string;
    destination: string;
    consent_at: string | null;
    opted_out: boolean;
    detail: string;
  };
  let rows: Row[];
  // An invitation carries a personal link: it only ever goes to the address that signs in.
  if (data.kind === "invitation")
    rows = recipients.map((r) => ({
      channel: "email",
      destination: r.sign_in_email,
      consent_at: null,
      opted_out: false,
      detail: "Lien personnel ajouté à l’envoi",
    }));
  // A reminder is written to each person who still owes a reply, and says what is missing.
  else if (data.kind === "reminder") {
    const [guests, eligibility, responses, slots, events] = await Promise.all([
      c
        .from("wedding_guests")
        .select("id,name,group_id,email,whatsapp")
        .in("group_id", data.groups),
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
    const members: typeof allGuests = [];
    const missing: { groupId: string; guestIds: string[]; places: number }[] = [];
    for (const groupId of data.groups) {
      const groupSlots = allSlots.filter((s) => s.group_id === groupId);
      const people = allGuests.filter(
        (g) =>
          g.group_id === groupId &&
          !groupSlots.some((s) => s.guest_id === g.id && s.state === "declined"),
      );
      members.push(...people);
      const eligible = eligibility.filter(
        (e) =>
          people.some((g) => g.id === e.guest_id) && allEvents.some((v) => v.id === e.event_id),
      );
      const replies = responses.filter((r) => r.group_id === groupId);
      if (groupState(eligible, replies, groupSlots) === "complete") continue;
      const open = missingReplies(eligible, replies, groupSlots);
      missing.push({
        groupId,
        guestIds: [...new Set(open.unanswered.map((e) => e.guest_id))],
        places: open.openSlots,
      });
    }
    rows = reminderPlan({
      channels: data.channels,
      recipients,
      guests: members,
      missing,
      contacts,
    }).map((r) => ({ ...r, detail: writeAwaiting(r.awaiting) }));
  } else rows = contacts.map((r) => ({ ...r, detail: "" }));
  return planDestinations(rows, data.channels, whatsappAuto);
}

type PlanRow = {
  channel: string;
  destination: string;
  consent_at: string | null;
  opted_out: boolean;
  detail: string;
};

/** Each address and number once, with whether its message can leave on its own and why not. */
function planDestinations<T extends PlanRow>(
  rows: T[],
  channels: ("email" | "whatsapp")[],
  whatsappAuto: boolean,
) {
  return uniqueDestinations(
    rows
      .filter((r) => channels.includes(r.channel as "email" | "whatsapp"))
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

/**
 * Who a message with an audience goes to. Each person meant is written to at
 * an address or number of their own; those who gave none are named to the
 * first recipient of their group, who is told the message is for them too when
 * it is. Returns, beside the destinations: the groups concerned, how the people
 * are reached (by name), and for each destination its language and the
 * sentence the site adds there.
 */
export async function audiencePlan(
  c: Client,
  data: Pick<MessageInput, "channels">,
  audience: Audience,
  whatsappAuto: boolean,
  fallback: WeddingLocale = "fr",
) {
  const [groups, guests, eligibility, responses, slots, events, recipients, contacts] =
    await Promise.all([
      c.from("invitation_groups").select("id,preferred_language"),
      allRows((from, to) =>
        c
          .from("wedding_guests")
          .select("id,name,group_id,email,whatsapp")
          .order("id")
          .range(from, to),
      ),
      allRows((from, to) =>
        c.from("event_eligibility").select("*").order("guest_id").order("event_id").range(from, to),
      ),
      allRows((from, to) =>
        c
          .from("wedding_responses")
          .select("guest_id,event_id,attending,group_id")
          .order("id")
          .range(from, to),
      ),
      c.from("wedding_plus_ones").select("group_id,state,guest_id"),
      c.from("wedding_events").select("id,name").eq("published", true),
      c
        .from("invitation_recipients")
        .select("name,sign_in_email,group_id,preferred_language,recipient_slot,revoked_at")
        .is("revoked_at", null),
      c.from("wedding_contacts").select("*"),
    ]);
  const allGroups = checked(groups) ?? [],
    allSlots = checked(slots) ?? [],
    allRecipients = checked(recipients) ?? [],
    allContacts = checked(contacts) ?? [];
  const people = audiencePeople(audience, {
    groups: allGroups,
    guests,
    events: checked(events) ?? [],
    eligibility,
    responses,
    slots: allSlots,
  });
  const reach = audienceReach(people, {
    channels: data.channels,
    recipients: allRecipients,
    guests,
    contacts: allContacts,
  });
  const reminder = audienceKind(audience) === "reminder";
  const low = (value: string) => value.toLowerCase();
  const rows = reach.rows.map((r) => {
    // "Has replied" is said in a reminder only.
    const awaiting = reminder ? r.awaiting : { ...r.awaiting, answered: false };
    return {
      ...r,
      awaiting,
      // A reminder is owed to whoever signs in; any other message respects an address that asked for nothing more.
      opted_out:
        r.opted_out ||
        (!reminder &&
          allContacts.some(
            (contact) =>
              contact.channel === r.channel &&
              low(contact.destination) === low(r.destination) &&
              contact.opted_out,
          )),
      detail: writeAwaiting(awaiting, reminder ? "reply" : "message"),
    };
  });
  const name = (guestId: string) =>
    (guests.find((guest) => guest.id === guestId)?.name ?? "").replace(/\s+/g, " ").trim();
  const places = { recipients: allRecipients, contacts: allContacts, guests, groups: allGroups };
  const destinations = planDestinations(rows, data.channels, whatsappAuto).map((d) => {
    const language = destinationLocale(d.channel, d.destination, places, fallback);
    const awaiting = rows.find(
      (r) => r.channel === d.channel && low(r.destination) === low(d.destination),
    )?.awaiting;
    return {
      ...d,
      language,
      line: awaiting
        ? reminder
          ? awaitingLine(language, awaiting)
          : concernsLine(language, awaiting)
        : "",
    };
  });
  return {
    destinations,
    groupIds: [...new Set(rows.map((r) => r.groupId))],
    reach: {
      people: reach.people,
      places: reach.places,
      direct: reach.direct.map(name),
      relayed: reach.relayed.map(name),
      unreachable: reach.unreachable.map(name),
    },
  };
}

/** What stands between the settings and a real e-mail; empty when everything is ready. */
export function emailBlock(values: unknown) {
  const config = readSettings(values);
  if (!config.senderEmail) return "Indiquez l’adresse d’expédition dans « Réglages Emails ».";
  if (!config.senderVerified) return "Envoyez d’abord un e-mail de test réussi.";
  if (!config.sendingEnabled) return "L’envoi réel est désactivé dans « Réglages Emails ».";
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
    return "Indiquez le nom du modèle WhatsApp dans « Réglages WhatsApp ».";
  if (!config.whatsappVerified) return "Envoyez d’abord un message WhatsApp de test réussi.";
  if (!config.whatsappEnabled) return "L’envoi WhatsApp automatique est désactivé.";
  return "";
}

/** Which outside services the project is wired to, as yes or no: never the secrets themselves. */
/** Where the scheduler leaves the time of its last visit: one small file in the private storage. */
export const jobMarkPath = "system/sends-job";

/**
 * Notes that the scheduler has just called the site. Kept in a file of its own
 * rather than in the settings, so that a visit every few minutes can never
 * overwrite a setting being saved at the same moment. Never fails the job.
 */
export async function markJobRun(c: Client, now = new Date()) {
  try {
    await c.storage
      .from("wedding-private")
      .upload(jobMarkPath, new Blob([now.toISOString()], { type: "text/plain" }), {
        upsert: true,
        contentType: "text/plain",
      });
  } catch {
    // The messages matter; the note does not.
  }
}

/** When the scheduler last called the site, or null when it never did (or the note cannot be read). */
export async function readJobRun(c: Client) {
  try {
    const file = await c.storage.from("wedding-private").download(jobMarkPath);
    if (file.error || !file.data) return null;
    const at = (await file.data.text()).trim();
    return Number.isNaN(Date.parse(at)) ? null : at;
  } catch {
    return null;
  }
}

export function sendingStatus() {
  const has = (name: string) => !!process.env[name];
  return {
    mail: has("RESEND_API_KEY") && has("LOVABLE_API_KEY"),
    spotify: has("SPOTIFY_CLIENT_ID") && has("SPOTIFY_CLIENT_SECRET"),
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
 * What fills a template. A message: its first variable is the text, its second the link
 * to the site. A sign-in code: WhatsApp's authentication template takes the code twice,
 * once in its text and once behind its "copy the code" button.
 */
export function whatsappComponents(content: { text: string; link: string } | { code: string }) {
  if ("code" in content)
    return [
      { type: "body", parameters: [{ type: "text", text: content.code }] },
      {
        type: "button",
        sub_type: "url",
        index: "0",
        parameters: [{ type: "text", text: content.code }],
      },
    ];
  return [
    {
      type: "body",
      parameters: [
        { type: "text", text: whatsappParam(content.text) },
        { type: "text", text: content.link },
      ],
    },
  ];
}

/**
 * What to do about a refusal, for the codes met when setting WhatsApp up. Meta's own
 * list: https://developers.facebook.com/documentation/business-messaging/whatsapp/support/error-codes
 */
const whatsappAdvice: Record<number, string> = {
  131037:
    "le nom d’affichage du numéro n’est pas encore approuvé par Meta. À faire dans le gestionnaire WhatsApp → Numéros de téléphone : soumettre ou corriger le nom, puis attendre sa validation.",
  132001:
    "ce modèle n’existe pas dans cette langue, ou n’est pas encore approuvé. Vérifiez dans le gestionnaire WhatsApp son nom exact, son statut et son code de langue.",
  132000:
    "le modèle n’attend pas le même nombre de variables. Un modèle de message attend {{1}} (le texte) et {{2}} (le lien) ; un modèle de code attend le code et le bouton « Copier le code ».",
  132012:
    "une variable du modèle n’a pas la forme attendue. Vérifiez que le modèle est du bon type.",
  132015:
    "le modèle est suspendu par Meta pour sa qualité : modifiez-le et attendez son approbation.",
  132016: "le modèle est désactivé définitivement par Meta : créez-en un nouveau.",
  131042:
    "le moyen de paiement du compte WhatsApp Business pose problème : vérifiez la facturation chez Meta.",
  131031: "le compte WhatsApp Business est restreint ou désactivé par Meta.",
  131048: "le numéro a atteint sa limite d’envoi : voyez son état dans le gestionnaire WhatsApp.",
  131049:
    "Meta n’a pas remis ce message pour limiter les sollicitations : attendez au moins 24 heures avant de le renvoyer.",
  131056: "trop de messages vers ce même numéro en peu de temps : réessayez plus tard.",
  131026:
    "le message n’a pas pu être remis à ce numéro (pas de compte WhatsApp, version trop ancienne ou conditions non acceptées).",
  133010: "le numéro d’envoi n’est pas enregistré sur la plateforme WhatsApp Business.",
  190: "la connexion à WhatsApp a expiré : reliez à nouveau le compte dans le connecteur.",
};
/** The sentence added to a refusal the site knows what to say about; empty otherwise. */
export const whatsappHint = (code: unknown) =>
  typeof code === "number" && whatsappAdvice[code] ? ` — À savoir : ${whatsappAdvice[code]}` : "";

/** One WhatsApp message through the connected WhatsApp Business account, written with an approved template. */
export async function deliverWhatsApp(
  message: { to: string; template: string; language: string } & (
    { text: string; link: string } | { code: string }
  ),
): Promise<Outcome> {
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
          components: whatsappComponents(message),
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
          .slice(0, 300)}${whatsappHint(code)}`,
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
/**
 * Checks a sign-in code for an account whose address the browser was never told,
 * and hands back that account's session. The check runs on a client of its own:
 * a session is never installed on the shared privileged client.
 */
export async function codeSession(input: { email: string; code: string; userId: string }) {
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env["SUPABASE_URL"],
    key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) return null;
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const verified = await client.auth.verifyOtp({
    type: "magiclink",
    email: input.email,
    token: input.code,
  });
  if (verified.error || !verified.data.session || verified.data.user?.id !== input.userId)
    return null;
  return {
    access_token: verified.data.session.access_token,
    refresh_token: verified.data.session.refresh_token,
  };
}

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

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");

/**
 * The personal link of a recipient, worked out rather than drawn at random: the
 * same recipient gets the same link in every message, so a later message never
 * breaks the link of an earlier one. Only its fingerprint is kept in the
 * database. It changes when the access is renewed (validAfter moves), and it
 * cannot be worked out without the server's own key.
 */
export async function linkToken(recipientId: string, validAfter: string) {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
  if (!secret) throw new Error("Lien personnel indisponible.");
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const stamp = new Date(validAfter).getTime();
  return hex(
    new Uint8Array(
      await crypto.subtle.sign("HMAC", key, encoder.encode(`lp27-link:${recipientId}:${stamp}`)),
    ),
  );
}

/**
 * A recipient's personal link. renew: a new link is made, the one before stops
 * working and the sessions opened with it are closed. Otherwise the current
 * link is handed out again, and written down only if the database does not
 * hold it yet (a link from before links were worked out is replaced once).
 */
export async function personalToken(client: Client, recipientId: string, renew = false) {
  const recipient = required(
    checked(await client.from("invitation_recipients").select("*").eq("id", recipientId).single()),
  );
  const userId = await recipientAccount(recipient);
  const validAfter = renew
    ? new Date(Math.ceil(Date.now() / 1000) * 1000).toISOString()
    : recipient.access_valid_after;
  const token = await linkToken(recipient.id, validAfter);
  const hash = hex(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))),
  );
  if (renew || recipient.token_hash !== hash || recipient.user_id !== userId)
    checked(
      await client
        .from("invitation_recipients")
        .update({
          user_id: userId,
          token_hash: hash,
          ...(renew ? { revoked_at: null, access_valid_after: validAfter } : {}),
        })
        .eq("id", recipientId),
    );
  return token;
}

/**
 * Gives a recipient a new personal link. The link issued before stops working, and
 * sessions opened with it are closed: there is only ever one valid link per recipient.
 */
export const issuePersonalToken = (client: Client, recipientId: string) =>
  personalToken(client, recipientId, true);

/**
 * Writes the address and the number an administrator entered for a guest. A
 * field left out is left as it is; an empty one is cleared. A number is only
 * kept with the administrator's word that its owner agreed to be written to on
 * WhatsApp; someone who asked for no more messages stays unsubscribed.
 */
export async function writeGuestContact(
  c: Client,
  guest: { id: string; group_id: string; email: string; whatsapp: string },
  input: {
    email?: string | undefined;
    whatsapp?: string | undefined;
    consent?: boolean | undefined;
  },
  userId: string,
) {
  if (input.email === undefined && input.whatsapp === undefined) return;
  const email =
    input.email === undefined
      ? guest.email
      : input.email
        ? normalizeContact("email", input.email)
        : "";
  const whatsapp =
    input.whatsapp === undefined
      ? guest.whatsapp
      : input.whatsapp
        ? normalizeContact("whatsapp", input.whatsapp)
        : "";
  if (whatsapp && whatsapp !== guest.whatsapp && input.consent !== true)
    throw new Error(
      "Un numéro WhatsApp ne s’enregistre qu’avec l’accord de la personne : cochez la case qui le confirme.",
    );
  if (email !== guest.email || whatsapp !== guest.whatsapp)
    checked(await c.from("wedding_guests").update({ email, whatsapp }).eq("id", guest.id));
  const known = async (channel: "email" | "whatsapp", destination: string) =>
    checked(
      await c
        .from("wedding_contacts")
        .select("id,consent_at")
        .eq("group_id", guest.group_id)
        .eq("channel", channel)
        .eq("destination", destination)
        .maybeSingle(),
    );
  if (email && !(await known("email", email)))
    checked(
      await c.from("wedding_contacts").insert({
        group_id: guest.group_id,
        channel: "email",
        destination: email,
        confirmed_by: userId,
      }),
    );
  if (whatsapp && input.consent === true) {
    const row = await known("whatsapp", whatsapp);
    const agreed = { consent_at: new Date().toISOString(), confirmed_by: userId };
    if (!row)
      checked(
        await c.from("wedding_contacts").insert({
          group_id: guest.group_id,
          channel: "whatsapp",
          destination: whatsapp,
          ...agreed,
        }),
      );
    else if (!row.consent_at)
      checked(await c.from("wedding_contacts").update(agreed).eq("id", row.id));
  }
}

const sha256 = async (text: string) =>
  hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));

/** The fingerprint the database keeps of a personal link. */
export const linkFingerprint = sha256;

/**
 * Where attempts are kept, in the private storage: one folder a key, one for
 * all. Each attempt is an empty file named after the moment it was made; an
 * address or a number is never written there, only its fingerprint.
 */
const attemptFolder = (kind: AttemptKind, key: string) =>
  kind === "link"
    ? `system/link-tries/${key ? `g-${key}` : "all"}`
    : `system/tries-${kind}/${key ? `k-${key}` : "all"}`;

/** The key an address or a number is counted under: a fingerprint, the same whatever its capitals. */
export const attemptKey = async (value: string) =>
  (await sha256(value.trim().toLowerCase())).slice(0, 32);

async function countedTries(admin: Client, folder: string, now: number) {
  const listed = await admin.storage
    .from("wedding-private")
    .list(folder, { limit: 200, sortBy: { column: "name", order: "desc" } });
  // A list that cannot be read counts as full: nothing is opened on a guess.
  if (listed.error) return Number.POSITIVE_INFINITY;
  const { counted, expired } = sortTries(
    (listed.data ?? []).map((file) => file.name),
    now,
  );
  if (expired.length)
    await admin.storage.from("wedding-private").remove(expired.map((name) => `${folder}/${name}`));
  return counted.length;
}

/** Too much was tried within the hour, for this key or for the whole site: the door waits. */
export async function attemptsExceeded(
  admin: Client,
  kind: AttemptKind,
  key: string,
  now = Date.now(),
) {
  const [own, overall] = await Promise.all([
    countedTries(admin, attemptFolder(kind, key), now),
    countedTries(admin, attemptFolder(kind, ""), now),
  ]);
  return own >= attemptLimits[kind].perKey || overall >= attemptLimits[kind].overall;
}

/** Keeps an attempt, so that codes cannot be asked for or tried one after the other. */
export async function noteAttempt(admin: Client, kind: AttemptKind, key: string, now = Date.now()) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(4)));
  const body = new Uint8Array(0);
  await Promise.all(
    [attemptFolder(kind, key), attemptFolder(kind, "")].map((folder) =>
      admin.storage
        .from("wedding-private")
        .upload(`${folder}/${tryName(now, salt)}`, body, { contentType: "text/plain" }),
    ),
  );
}

/** Too many wrong codes were tried within the hour, for this group or for the whole site: short links wait. */
export const linkTriesExceeded = (admin: Client, slug: string, now = Date.now()) =>
  attemptsExceeded(admin, "link", slug, now);

/** Keeps a wrong try, so that codes cannot be tried one after the other. */
export const noteLinkTry = (admin: Client, slug: string, now = Date.now()) =>
  noteAttempt(admin, "link", slug, now);

/**
 * A sign-in code is checked only while its address or number has tries left;
 * a wrong one is counted. Null when the door waits or the code is wrong.
 */
export async function guardedCode<T>(
  admin: Client,
  identity: string,
  check: () => Promise<T | null>,
  now = Date.now(),
): Promise<T | null> {
  const key = await attemptKey(identity);
  if (await attemptsExceeded(admin, "code", key, now)) return null;
  const session = await check();
  if (!session) await noteAttempt(admin, "code", key, now);
  return session;
}

/**
 * A sign-in code may be asked for: counts the request, known address or not,
 * and says false once too many were made within the hour.
 */
export async function mayAskCode(admin: Client, identity: string, now = Date.now()) {
  const key = await attemptKey(identity);
  if (await attemptsExceeded(admin, "ask", key, now)) return false;
  await noteAttempt(admin, "ask", key, now);
  return true;
}

/**
 * The access a short link stands for: the group's name as an address writes
 * it, and four characters. The four characters are worked out again from each
 * access of the groups of that name, and compared; nothing is kept that would
 * give them away. Four characters can be guessed, so wrong tries are counted:
 * past a few within the hour, for one group or for the whole site, short links
 * wait (even the right one) and the sign-in by code remains. The code of a
 * link that was never handed out, or was replaced since, opens nothing.
 */
export async function shortLinkHolder(admin: Client, slug: string, code: string, now = Date.now()) {
  const saved = checked(await admin.from("wedding_settings").select("values").single());
  if (!readSettings(saved?.values).shortLinks) return null;
  if (await linkTriesExceeded(admin, slug, now)) return null;
  const groups = (
    await allRows((from, to) =>
      admin.from("invitation_groups").select("id,display_name").order("id").range(from, to),
    )
  ).filter((group) => groupSlug(group.display_name) === slug);
  const holders = groups.length
    ? (checked(
        await admin
          .from("invitation_recipients")
          .select("id,sign_in_email,user_id,revoked_at,access_valid_after,token_hash")
          .in(
            "group_id",
            groups.map((group) => group.id),
          )
          .is("revoked_at", null),
      ) ?? [])
    : [];
  for (const holder of holders) {
    if (!holder.user_id || !holder.token_hash) continue;
    const token = await linkToken(holder.id, holder.access_valid_after);
    if (shortCode(token) !== code || (await sha256(token)) !== holder.token_hash) continue;
    return { ...holder, token_hash: holder.token_hash };
  }
  await noteLinkTry(admin, slug, now);
  return null;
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
  const { kind, page } = readSendKind(send.kind);
  // A message written in several languages: each reader gets the text in theirs.
  const stored = readStoredMessage(send.body);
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
        await c
          .from("invitation_groups")
          .select("id,preferred_language,display_name")
          .in("id", send.group_ids),
      ) ?? []);
  const recipients = none
    ? []
    : (checked(
        await c
          .from("invitation_recipients")
          .select("id,group_id,preferred_language,sign_in_email,recipient_slot")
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
  // An address typed for a guest by the administrators belongs to that guest's group too.
  const owners = none
    ? []
    : (checked(
        await c
          .from("wedding_guests")
          .select("group_id,email,whatsapp")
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
          .update({
            status: "failed",
            reason: ["Envoi interrompu avant confirmation", deliveryNote(delivery.reason)]
              .filter(Boolean)
              .join(" · "),
          })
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
    const owner = owners.find(
      (guest) =>
        !!(whatsapp ? guest.whatsapp : guest.email) &&
        (whatsapp ? guest.whatsapp : (guest.email ?? "").toLowerCase()) ===
          (whatsapp ? delivery.destination : delivery.destination.toLowerCase()),
    );
    const group = groups.find(
      (g) => g.id === (recipient?.group_id ?? contact?.group_id ?? owner?.group_id),
    );
    const language =
      locale(recipient?.preferred_language) ??
      locale(group?.preferred_language) ??
      config.defaultLanguage;
    const words = stored
      ? textFor(stored.texts, language, config.defaultLanguage)
      : { subject: send.subject, body: send.body };
    // What the site adds for this reader: the replies still awaited, or who else the message is for.
    const awaiting = kind === "reminder" ? readAwaiting(delivery.reason) : null;
    const concerns = kind === "reminder" ? null : readAwaiting(delivery.reason, "message");
    const missing = awaiting
      ? awaitingLine(language, awaiting)
      : concerns
        ? concernsLine(language, concerns)
        : "";
    // Who this message speaks of is kept whatever happens to it, so that a retry says the same.
    const note = deliveryNote(delivery.reason);
    // Someone who withdrew their agreement since the message was prepared receives nothing.
    // (An invitation or a reminder to a sign-in address is not written to a contact.)
    const personalMail = !whatsapp && !!recipient && (kind === "invitation" || kind === "reminder");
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
          .update({ status: "skipped", reason: [withdrawn, note].filter(Boolean).join(" · ") })
          .eq("id", delivery.id),
      );
      continue;
    }
    let outcome: Outcome;
    try {
      if (kind === "invitation" && !recipient)
        throw new Error("Destinataire introuvable ou accès révoqué.");
      // The link opens the page meant, already signed in. At a sign-in address it is that
      // person's own link; at an address or a number the group gave for one of its members,
      // it is the link of the group's first recipient, when the settings allow it.
      const holder =
        recipient ??
        (config.contactLinks && group ? groupReferent(recipients, group.id) : undefined);
      let token: string | undefined;
      try {
        token = holder ? await personalToken(c, holder.id) : undefined;
      } catch (error) {
        // An invitation is nothing without its link; any other message still leaves, with the sign-in.
        if (kind === "invitation") throw error;
      }
      // The link in its short form (the group's name and four characters) unless the settings say otherwise.
      const holderGroup = groups.find((g) => g.id === holder?.group_id) ?? group;
      const link = mailLink(
        page,
        origin,
        token
          ? linkPath({
              token,
              groupName: holderGroup?.display_name ?? "",
              short: config.shortLinks,
            })
          : undefined,
      );
      if (whatsapp) {
        outcome = await deliverWhatsApp({
          to: delivery.destination,
          template: config.whatsappTemplate,
          language: templateLanguageFor(config, language),
          text: missing ? `${words.body} ${missing}` : words.body,
          link,
        });
      } else {
        const mail = composeMail({
          kind,
          page,
          personal: !!token,
          subject: words.subject,
          body: words.body,
          locale: language,
          link,
          coupleNames: config.coupleNames,
          title: group?.display_name ?? "",
          image: mailImageUrl(readMailImage(settings), origin),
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
          .update({
            status: "failed",
            reason: [outcome.error.slice(0, 500), note].filter(Boolean).join(" · "),
          })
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
      const channels = send.channels.filter(
        (channel): channel is "email" | "whatsapp" => channel === "email" || channel === "whatsapp",
      );
      // A message with an audience finds its people now: the groups it concerns are those of today.
      const audience = readStoredMessage(send.body)?.audience;
      const found = audience
        ? await audiencePlan(
            c,
            { channels },
            audience,
            !whatsappBlock(settings),
            readSettings(settings).defaultLanguage,
          )
        : null;
      if (found)
        checked(
          await c.from("wedding_sends").update({ group_ids: found.groupIds }).eq("id", send.id),
        );
      const destinations =
        found?.destinations ??
        (await messagePlan(
          c,
          {
            groups: send.group_ids,
            subject: send.subject,
            body: send.body,
            channels,
            kind: readSendKind(send.kind).kind,
          },
          !whatsappBlock(settings),
        ));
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
