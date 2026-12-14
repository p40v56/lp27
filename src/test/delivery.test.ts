import { createHash, createHmac, webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isStopWord,
  readMailEvent,
  readWhatsAppEvents,
  verifyMailSignature,
  whatsappParam,
} from "@/lib/delivery-events";
import {
  allRows,
  audiencePlan,
  deliveryNote,
  manualWhatsApp,
  messagePlan,
  networkErrorCode,
  nobodyReason,
  pageSize,
  processSend,
  deliverWhatsApp,
  issuePersonalToken,
  personalToken,
  shortLinkHolder,
  guardedCode,
  mayAskCode,
  noteAttempt,
  attemptKey,
  writeGuestContact,
  linkTriesExceeded,
  noteLinkTry,
  recipientAccount,
  runDueSends,
  type Client,
} from "@/lib/sending";
import {
  handleMailHook,
  carriesJobKey,
  handleSendsJob,
  handleWhatsAppHook,
} from "@/lib/notifications";
import { readSettings, templateLanguageFor } from "@/lib/wedding-settings";
import { everyone, writeStoredMessage } from "@/lib/message-spec";
import { attemptLimits, attemptWindow, linkTries, shortCode } from "@/lib/short-link";

type Row = Record<string, unknown>;

const accounts = vi.hoisted(() => ({
  getUserById: vi.fn(),
  createUser: vi.fn(),
  listUsers: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { auth: { admin: accounts } },
}));

/**
 * A small stand-in for the database: tables held in memory, with the few
 * filters the sending code uses and the rule that a send never lists the same
 * destination twice.
 */
function fakeDb(tables: Record<string, Row[]>) {
  const from = (name: string) => {
    const filters: ((row: Row) => boolean)[] = [];
    let action: "select" | "update" | "insert" | "delete" = "select";
    let patch: Row = {};
    let inserted: Row[] = [];
    let max = Infinity;
    let one = false;
    let head = false;
    const orderKeys: string[] = [];
    let window: [number, number] | null = null;
    const rows = () => (tables[name] ??= []);
    const run = () => {
      if (action === "insert") {
        if (
          name === "wedding_deliveries" &&
          inserted.some((r) =>
            rows().some(
              (x) =>
                x["send_id"] === r["send_id"] &&
                x["channel"] === r["channel"] &&
                x["destination"] === r["destination"],
            ),
          )
        )
          return { data: null, error: { message: "duplicate key" } };
        const added = inserted.map((r) => ({
          id: webcrypto.randomUUID(),
          provider_id: null,
          ...r,
        }));
        rows().push(...added);
        return { data: one ? added[0] : added, error: null };
      }
      let hit = rows().filter((r) => filters.every((f) => f(r)));
      if (action === "update") {
        hit.forEach((r) => Object.assign(r, patch));
        return { data: hit.map((r) => ({ ...r })), error: null };
      }
      if (action === "delete") {
        tables[name] = rows().filter((r) => !hit.includes(r));
        return { data: null, error: null };
      }
      if (orderKeys.length)
        hit = [...hit].sort((a, b) =>
          orderKeys.reduce(
            (order, key) => order || String(a[key]).localeCompare(String(b[key])),
            0,
          ),
        );
      const count = hit.length;
      if (window) hit = hit.slice(window[0], window[1] + 1);
      // Like the real database: one call never hands over more than a thousand rows.
      hit = hit.slice(0, Math.min(max, pageSize));
      if (head) return { data: null, count, error: null };
      return { data: one ? (hit[0] ?? null) : hit.map((r) => ({ ...r })), count, error: null };
    };
    const q = {
      select(_columns?: string, options?: { head?: boolean }) {
        if (options?.head) head = true;
        return q;
      },
      insert(value: Row | Row[]) {
        action = "insert";
        inserted = Array.isArray(value) ? value : [value];
        return q;
      },
      update(value: Row) {
        action = "update";
        patch = value;
        return q;
      },
      delete() {
        action = "delete";
        return q;
      },
      eq(key: string, value: unknown) {
        filters.push((r) => r[key] === value);
        return q;
      },
      in(key: string, values: unknown[]) {
        filters.push((r) => values.includes(r[key]));
        return q;
      },
      is(key: string, value: unknown) {
        filters.push((r) => (r[key] ?? null) === value);
        return q;
      },
      not(key: string, _operator: string, value: unknown) {
        filters.push((r) => (r[key] ?? null) !== value);
        return q;
      },
      lte(key: string, value: string) {
        filters.push((r) => typeof r[key] === "string" && (r[key] as string) <= value);
        return q;
      },
      order(key: string) {
        orderKeys.push(key);
        return q;
      },
      range(from: number, to: number) {
        window = [from, to];
        return q;
      },
      limit(count: number) {
        max = count;
        return q;
      },
      single() {
        one = true;
        return q;
      },
      maybeSingle() {
        one = true;
        return q;
      },
      then<T>(resolve: (value: ReturnType<typeof run>) => T, reject?: (reason: unknown) => T) {
        return Promise.resolve(run()).then(resolve, reject);
      },
    };
    return q;
  };
  return { from } as unknown as Client;
}

const mailSecret = `whsec_${Buffer.from("un secret de test").toString("base64")}`;
function signedMail(body: string, at = Date.now()) {
  const timestamp = String(Math.floor(at / 1000));
  const signature = createHmac("sha256", Buffer.from("un secret de test"))
    .update(`msg_1.${timestamp}.${body}`)
    .digest("base64");
  return { id: "msg_1", timestamp, signature: `v1,${signature}` };
}
/** The headers Lovable adds when it passes on a WhatsApp notification. */
const signedWhatsApp = (body: string, secret = "cle-whatsapp", at = Date.now()) => {
  const timestamp = String(Math.floor(at / 1000));
  return {
    "x-lovable-timestamp": timestamp,
    "x-lovable-signature": `sha256=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`,
  };
};

const secrets = [
  "LOVABLE_API_KEY",
  "RESEND_API_KEY",
  "RESEND_WEBHOOK_SECRET",
  "WHATSAPP_API_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
];

beforeEach(() => {
  // The test page's own crypto has no signing; the server's has.
  if (!globalThis.crypto?.subtle) vi.stubGlobal("crypto", webcrypto);
  for (const name of secrets) delete process.env[name];
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Proof of who is calling", () => {
  it("accepts a notification signed by the mail service, and only that", async () => {
    const body = JSON.stringify({ type: "email.delivered", data: { email_id: "re_1" } });
    const good = signedMail(body);
    const check = (change: Partial<Parameters<typeof verifyMailSignature>[0]>) =>
      verifyMailSignature({ secret: mailSecret, ...good, body, ...change });
    expect(await check({})).toBe(true);
    // Several signatures may be listed: one good one is enough.
    expect(await check({ signature: `v1,AAAA ${good.signature}` })).toBe(true);
    expect(await check({ body: `${body} ` })).toBe(false);
    expect(await check({ id: "msg_2" })).toBe(false);
    expect(await check({ secret: `whsec_${Buffer.from("autre").toString("base64")}` })).toBe(false);
    expect(await check({ signature: null })).toBe(false);
    expect(await check({ signature: "v1," })).toBe(false);
    expect(await check({ secret: "" })).toBe(false);
  });

  it("refuses a signed notification that is more than five minutes old", async () => {
    const body = "{}";
    const old = signedMail(body, Date.now() - 6 * 60_000);
    expect(await verifyMailSignature({ secret: mailSecret, ...old, body })).toBe(false);
    const recent = signedMail(body, Date.now() - 4 * 60_000);
    expect(await verifyMailSignature({ secret: mailSecret, ...recent, body })).toBe(true);
  });
});

describe("What a notification says", () => {
  it("reads the fate of an e-mail", () => {
    const event = (type: string, extra: Row = {}) =>
      readMailEvent({ type, data: { email_id: "re_1", ...extra } });
    expect(event("email.delivered")).toEqual({
      providerId: "re_1",
      status: "delivered",
      reason: null,
      from: ["sent"],
    });
    expect(event("email.bounced", { bounce: { message: "Boîte inexistante" } })).toMatchObject({
      status: "failed",
      reason: "Rejeté par la messagerie du destinataire : Boîte inexistante",
      from: ["sent", "delivered"],
    });
    expect(event("email.delivery_delayed")).toMatchObject({ status: "sent", from: ["sent"] });
    expect(event("email.complained")).toMatchObject({
      status: "delivered",
      reason: "Signalé comme indésirable par le destinataire",
    });
    // Opened, clicked, sent: nothing to change here.
    expect(event("email.opened")).toBeNull();
    expect(event("email.sent")).toBeNull();
    expect(readMailEvent({ type: "email.delivered", data: {} })).toBeNull();
    expect(readMailEvent("n’importe quoi")).toBeNull();
  });

  it("reads the fate of WhatsApp messages and the replies that ask to stop", () => {
    const payload = {
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [
                  { id: "wamid.1", status: "sent" },
                  { id: "wamid.1", status: "delivered" },
                  { id: "wamid.2", status: "read" },
                  {
                    id: "wamid.3",
                    status: "failed",
                    errors: [
                      {
                        code: 131026,
                        title: "Message undeliverable",
                        error_data: { details: "Numéro sans WhatsApp" },
                      },
                    ],
                  },
                ],
                messages: [
                  { from: "33611111111", type: "text", text: { body: " Stop. " } },
                  { from: "33622222222", type: "text", text: { body: "Merci beaucoup" } },
                ],
              },
            },
          ],
        },
      ],
    };
    const { changes, stops } = readWhatsAppEvents(payload);
    expect(changes).toEqual([
      { providerId: "wamid.1", status: "delivered", reason: null, from: ["sent"] },
      { providerId: "wamid.2", status: "delivered", reason: null, from: ["sent"] },
      {
        providerId: "wamid.3",
        status: "failed",
        reason: "Refusé par WhatsApp : Message undeliverable · Numéro sans WhatsApp : code 131026",
        from: ["sent", "delivered"],
      },
    ]);
    expect(stops).toEqual(["33611111111"]);
    expect(readWhatsAppEvents(null)).toEqual({ changes: [], stops: [] });
  });

  it("recognises STOP however it is typed, and nothing else", () => {
    for (const word of ["STOP", "stop", " Stop! ", "Arrêt", "ARRET", "unsubscribe", "توقف"])
      expect(isStopWord(word)).toBe(true);
    for (const word of ["", "Non stop", "Stop it please", "Merci"])
      expect(isStopWord(word)).toBe(false);
  });

  it("writes a text the way a WhatsApp template variable accepts it", () => {
    expect(whatsappParam("Bonjour,\n\nà  samedi\t!     Bises ")).toBe("Bonjour, à samedi ! Bises");
    const long = whatsappParam("a".repeat(900));
    expect(long).toHaveLength(700);
    expect(long.endsWith("…")).toBe(true);
  });

  it("picks the template language of the reader, else the site's default", () => {
    const settings = readSettings({
      whatsapp_template: "message_des_maries",
      whatsapp_languages: { fr: "fr", en: "en_US", ar: "" },
      default_language: "en",
    });
    expect(settings.whatsappTemplate).toBe("message_des_maries");
    expect(templateLanguageFor(settings, "fr")).toBe("fr");
    expect(templateLanguageFor(settings, "ar")).toBe("en_US");
    expect(readSettings({ whatsapp_template: "Nom Invalide" }).whatsappTemplate).toBe("");
    expect(readSettings({}).whatsappLanguages).toEqual({
      fr: "fr",
      en: "en",
      ar: "ar",
    });
    expect(readSettings({}).whatsappEnabled).toBe(false);
  });
});

const groupId = "g1";
const ready = {
  sender_email: "mariage@site.example",
  sender_verified: true,
  sending_enabled: true,
  couple_names: "A & B",
  whatsapp_template: "message_des_maries",
  whatsapp_verified: true,
  whatsapp_enabled: true,
  site_origin: "https://site.example",
};
function connect() {
  process.env["LOVABLE_API_KEY"] = "cle";
  process.env["RESEND_API_KEY"] = "cle";
  process.env["WHATSAPP_API_KEY"] = "cle-whatsapp";
}
function world(extra: Record<string, Row[]> = {}, settings: Row = ready) {
  return {
    wedding_settings: [{ id: true, values: settings }],
    invitation_groups: [
      { id: groupId, preferred_language: "en", display_name: "Famille Éloi-Test" },
    ],
    invitation_recipients: [
      {
        id: "r1",
        group_id: groupId,
        name: "Camille",
        recipient_slot: 1,
        sign_in_email: "camille@example.com",
        preferred_language: "fr",
        revoked_at: null,
        user_id: null,
        token_hash: null,
        access_valid_after: "2026-01-01T00:00:00.000Z",
      },
    ],
    wedding_contacts: [
      {
        id: "c1",
        group_id: groupId,
        channel: "email",
        destination: "a@example.com",
        consent_at: "2026-01-01T00:00:00Z",
        opted_out: false,
      },
      {
        id: "c2",
        group_id: groupId,
        channel: "whatsapp",
        destination: "+33611111111",
        consent_at: "2026-01-01T00:00:00Z",
        opted_out: false,
      },
      {
        id: "c3",
        group_id: groupId,
        channel: "whatsapp",
        destination: "+33622222222",
        consent_at: null,
        opted_out: false,
      },
    ],
    wedding_guests: [{ id: "p1", name: "Camille", group_id: groupId, email: "", whatsapp: "" }],
    event_eligibility: [{ guest_id: "p1", event_id: "e1" }],
    wedding_responses: [],
    wedding_plus_ones: [],
    wedding_events: [{ id: "e1", name: { fr: "Dîner" }, published: true }],
    wedding_sends: [],
    wedding_deliveries: [],
    ...extra,
  } as Record<string, Row[]>;
}
const announcement = {
  groups: [groupId],
  subject: "Nouvelles",
  body: "Bonjour,\n\nle programme est en ligne.",
  channels: ["email", "whatsapp"] as ("email" | "whatsapp")[],
  kind: "announcement" as const,
};

/** Answers for the two services: every call is kept, in order. */
function services(
  whatsapp: () => Response = () => Response.json({ messages: [{ id: "wamid.1" }] }),
) {
  const sent: { url: string; body: Row }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: { body: string }) => {
      sent.push({ url, body: JSON.parse(init.body) as Row });
      return url.includes("/whatsapp/") ? whatsapp() : Response.json({ id: "re_1" });
    }),
  );
  // No waiting between two messages in a test.
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void) => {
    run();
    return 0;
  }) as unknown as typeof setTimeout);
  return sent;
}

describe("Who a message goes to", () => {
  it("queues WhatsApp numbers that agreed when automatic sending is on, by hand otherwise", async () => {
    const auto = await messagePlan(fakeDb(world()), announcement, true);
    expect(auto).toEqual([
      {
        channel: "email",
        destination: "a@example.com",
        status: "queued",
        manual: false,
        reason: "",
      },
      {
        channel: "whatsapp",
        destination: "+33611111111",
        status: "queued",
        manual: false,
        reason: "",
      },
      {
        channel: "whatsapp",
        destination: "+33622222222",
        status: "skipped",
        manual: false,
        reason: "Accord absent",
      },
    ]);
    const byHand = await messagePlan(fakeDb(world()), announcement, false);
    expect(byHand[1]).toEqual({
      channel: "whatsapp",
      destination: "+33611111111",
      status: "skipped",
      manual: true,
      reason: manualWhatsApp,
    });
  });

  it("reminds each person who still owes an answer, not the whole group", async () => {
    const reminder = { ...announcement, kind: "reminder" as const };
    // Camille signs in for the group; Alex gave a number; Sam gave nothing; Noa has answered.
    const family = (replies: Row[] = []) =>
      world({
        wedding_guests: [
          { id: "p1", name: "Camille", group_id: groupId, email: "", whatsapp: "" },
          { id: "p2", name: "Alex", group_id: groupId, email: "", whatsapp: "+33611111111" },
          { id: "p3", name: "Sam", group_id: groupId, email: "", whatsapp: "" },
          { id: "p4", name: "Noa", group_id: groupId, email: "a@example.com", whatsapp: "" },
        ],
        event_eligibility: ["p1", "p2", "p3", "p4"].map((guest_id) => ({
          guest_id,
          event_id: "e1",
        })),
        wedding_responses: [
          { guest_id: "p4", event_id: "e1", attending: true, group_id: groupId },
          ...replies,
        ],
      });
    const plan = await messagePlan(fakeDb(family()), reminder, true);
    expect(plan.map((d) => [d.channel, d.destination, d.status, d.reason])).toEqual([
      // Camille is written to for herself and, as the group's first recipient, for Sam.
      [
        "email",
        "camille@example.com",
        "queued",
        "Manque : sa réponse, Sam [sans coordonnées] [écrit à Camille]",
      ],
      // Alex is written to directly; Noa, who has answered, and the other numbers are left alone.
      ["whatsapp", "+33611111111", "queued", "Manque : sa réponse [écrit à Alex]"],
    ]);
    // Once Camille has answered, she is thanked and only told about Sam.
    const later = family([{ guest_id: "p1", event_id: "e1", attending: false, group_id: groupId }]);
    expect(
      (await messagePlan(fakeDb(later), reminder, true)).map((d) => [d.destination, d.reason]),
    ).toEqual([
      ["+33611111111", "Manque : sa réponse [écrit à Alex]"],
      ["camille@example.com", "Manque : Sam [a répondu] [sans coordonnées] [écrit à Camille]"],
    ]);
    const answered = world({
      wedding_responses: [{ guest_id: "p1", event_id: "e1", attending: true, group_id: groupId }],
    });
    expect(await messagePlan(fakeDb(answered), reminder, true)).toEqual([]);
  });

  it("sends an invitation, with its personal link, to the sign-in address only", async () => {
    const plan = await messagePlan(fakeDb(world()), { ...announcement, kind: "invitation" }, true);
    expect(plan.map((d) => [d.channel, d.destination])).toEqual([["email", "camille@example.com"]]);
  });
});

describe("Sending what is waiting", () => {
  const queued = (rows: Row[]) =>
    world({
      wedding_sends: [
        {
          id: "s1",
          subject: "Nouvelles",
          body: announcement.body,
          kind: "announcement",
          group_ids: [groupId],
          channels: ["email", "whatsapp"],
          dry_run: false,
          scheduled_at: null,
        },
      ],
      wedding_deliveries: rows.map((row, index) => ({
        id: `d${index + 1}`,
        send_id: "s1",
        status: "queued",
        reason: null,
        provider_id: null,
        ...row,
      })),
    });

  it("sends e-mails and WhatsApp messages, and keeps each service's reference", async () => {
    connect();
    const sent = services();
    const tables = queued([
      { channel: "email", destination: "a@example.com" },
      { channel: "whatsapp", destination: "+33611111111" },
    ]);
    const step = await processSend(fakeDb(tables), "s1", "https://site.example");
    expect(step).toEqual({ sent: 2, failed: 0, slowed: false, remaining: 0, blocked: "" });
    expect(tables["wedding_deliveries"]).toMatchObject([
      { status: "sent", provider_id: "re_1", reason: null },
      { status: "sent", provider_id: "wamid.1", reason: null },
    ]);
    const [mail, chat] = sent;
    expect(mail?.url).toBe("https://connector-gateway.lovable.dev/resend/emails");
    expect(mail?.body).toMatchObject({
      from: "A & B <mariage@site.example>",
      to: ["a@example.com"],
    });
    // WhatsApp: the approved template, in the group's language, text on one line, then the link.
    expect(chat?.url).toBe("https://connector-gateway.lovable.dev/whatsapp/messages");
    expect(chat?.body).toEqual({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "33611111111",
      type: "template",
      template: {
        name: "message_des_maries",
        language: { code: "en" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: "Bonjour, le programme est en ligne." },
              { type: "text", text: "https://site.example/" },
            ],
          },
        ],
      },
    });
  });

  it("sends through the connector with both keys, naming no sender number", async () => {
    connect();
    const calls: { url: string; headers: Record<string, string> }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: { headers: Record<string, string> }) => {
        calls.push({ url, headers: init.headers });
        return Response.json({ messages: [{ id: "wamid.9" }] });
      }),
    );
    const outcome = await deliverWhatsApp({
      to: "+33 6 11 11 11 11",
      template: "lp27_message",
      language: "fr",
      text: "Bonjour",
      link: "https://site.example/",
    });
    expect(outcome).toEqual({ ok: true, id: "wamid.9" });
    expect(calls[0]?.headers).toMatchObject({
      Authorization: "Bearer cle",
      "X-Connection-Api-Key": "cle-whatsapp",
    });
    expect(calls[0]?.url).not.toMatch(/\d{6,}/);
  });

  it("does not try WhatsApp without the connector's key", async () => {
    process.env["LOVABLE_API_KEY"] = "cle";
    const outcome = await deliverWhatsApp({
      to: "33611111111",
      template: "lp27_message",
      language: "fr",
      text: "Bonjour",
      link: "https://site.example/",
    });
    expect(outcome).toMatchObject({ ok: false, status: 0 });
  });

  it("writes to nobody who withdrew their agreement since the message was prepared", async () => {
    connect();
    const sent = services();
    const tables = queued([{ channel: "whatsapp", destination: "+33611111111" }]);
    (tables["wedding_contacts"]?.[1] as Row)["opted_out"] = true;
    const step = await processSend(fakeDb(tables), "s1", "https://site.example");
    expect(step).toMatchObject({ sent: 0, failed: 0, remaining: 0 });
    expect(tables["wedding_deliveries"]?.[0]).toMatchObject({
      status: "skipped",
      reason: "Désinscrit",
    });
    expect(sent).toHaveLength(0);
  });

  it("keeps a message waiting when WhatsApp asks to slow down", async () => {
    connect();
    services(() =>
      Response.json({ error: { message: "Rate limit hit", code: 130429 } }, { status: 400 }),
    );
    const tables = queued([
      { channel: "whatsapp", destination: "+33611111111", reason: "Manque : Camille (Dîner)" },
    ]);
    const step = await processSend(fakeDb(tables), "s1", "https://site.example");
    expect(step).toMatchObject({ sent: 0, failed: 0, slowed: true, remaining: 1 });
    expect(tables["wedding_deliveries"]?.[0]).toMatchObject({
      status: "queued",
      reason: "Manque : Camille (Dîner)",
    });
  });

  it("shows WhatsApp's own reason when a message is refused", async () => {
    connect();
    services(() =>
      Response.json(
        {
          error: {
            message: "(#132001) Template name does not exist in the translation",
            code: 132001,
            error_data: { details: "template name (message_des_maries) does not exist in en" },
          },
        },
        { status: 404 },
      ),
    );
    const tables = queued([{ channel: "whatsapp", destination: "+33611111111" }]);
    const step = await processSend(fakeDb(tables), "s1", "https://site.example");
    expect(step).toMatchObject({ sent: 0, failed: 1, remaining: 0 });
    expect(tables["wedding_deliveries"]?.[0]).toMatchObject({ status: "failed" });
    expect(String(tables["wedding_deliveries"]?.[0]?.["reason"])).toContain(
      "Refusé par WhatsApp (code 132001)",
    );
  });

  it("sends the e-mails and leaves WhatsApp waiting, with the reason, when WhatsApp is switched off", async () => {
    connect();
    const sent = services();
    const tables = queued([
      { channel: "email", destination: "a@example.com" },
      { channel: "whatsapp", destination: "+33611111111" },
    ]);
    (tables["wedding_settings"]?.[0] as Row)["values"] = { ...ready, whatsapp_enabled: false };
    const step = await processSend(fakeDb(tables), "s1", "https://site.example");
    expect(step).toEqual({
      sent: 1,
      failed: 0,
      slowed: false,
      remaining: 0,
      blocked: "L’envoi WhatsApp automatique est désactivé.",
    });
    expect(sent).toHaveLength(1);
    expect(tables["wedding_deliveries"]?.[1]).toMatchObject({ status: "queued" });
  });

  it("tries once more, then keeps the message waiting, when the network cannot find the mail service", async () => {
    connect();
    const answers = [
      new Response("error code: 1016", { status: 530 }),
      Response.json({ id: "re_2" }),
      new Response("error code: 1016", { status: 530 }),
      new Response("error code: 1016", { status: 530 }),
    ];
    const posts = vi.fn(async () => answers.shift() ?? Response.json({ id: "re_x" }));
    vi.stubGlobal("fetch", posts);
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void) => {
      run();
      return 0;
    }) as unknown as typeof setTimeout);
    const tables = queued([
      { channel: "email", destination: "a@example.com" },
      { channel: "email", destination: "b@example.com" },
    ]);
    tables["wedding_contacts"]?.push({
      id: "c9",
      group_id: groupId,
      channel: "email",
      destination: "b@example.com",
      consent_at: null,
      opted_out: false,
    });
    const step = await processSend(fakeDb(tables), "s1", "https://site.example");
    // First message: found on the second try. Second message: not found twice, left waiting, not failed.
    expect(step).toMatchObject({ sent: 1, failed: 0, slowed: true, remaining: 1 });
    expect(tables["wedding_deliveries"]).toMatchObject([
      { status: "sent", provider_id: "re_2" },
      { status: "queued" },
    ]);
    expect(posts).toHaveBeenCalledTimes(4);
  });

  it("recognises a network error answered in place of a service", () => {
    expect(networkErrorCode("error code: 1016")).toBe("1016");
    expect(networkErrorCode(" error code: 522\n")).toBe("522");
    expect(networkErrorCode('{"message":"The domain is not verified"}')).toBe("");
    expect(networkErrorCode("")).toBe("");
  });

  it("never sends the same message twice when two runs overlap", async () => {
    connect();
    const sent = services();
    const tables = queued([{ channel: "email", destination: "a@example.com" }]);
    const db = fakeDb(tables);
    const [first, second] = await Promise.all([
      processSend(db, "s1", "https://site.example"),
      processSend(db, "s1", "https://site.example"),
    ]);
    expect(first.sent + second.sent).toBe(1);
    expect(sent).toHaveLength(1);
  });
});

describe("Messages programmed for later", () => {
  const programmed = (at: string, kind = "reminder") => ({
    id: at < new Date().toISOString() ? "due" : "later",
    subject: "Rappel",
    body: "Pensez à répondre.",
    kind,
    group_ids: [groupId],
    channels: ["email", "whatsapp"],
    dry_run: false,
    scheduled_at: at,
  });
  const past = new Date(Date.now() - 60_000).toISOString();
  const future = new Date(Date.now() + 86_400_000).toISOString();

  it("works out the recipients when the time has come, sends, and leaves later messages alone", async () => {
    connect();
    const sent = services();
    // Camille owes an answer, and gave the number that agreed to WhatsApp messages.
    const tables = world({
      wedding_sends: [programmed(past), programmed(future)],
      wedding_guests: [
        { id: "p1", name: "Camille", group_id: groupId, email: "", whatsapp: "+33611111111" },
      ],
    });
    const db = fakeDb(tables);
    const run = await runDueSends(db, "https://autre.example");
    expect(run).toEqual({ planned: 1, sent: 2, failed: 0, remaining: 0 });
    expect(
      tables["wedding_deliveries"]?.map((d) => [d["send_id"], d["channel"], d["status"]]),
    ).toEqual([
      ["due", "email", "sent"],
      ["due", "whatsapp", "sent"],
    ]);
    // Links use the site's own address kept in the settings and open the reply; the reminder
    // says what is missing, in the reader's language.
    expect(String(sent[0]?.body["html"])).toContain('href="https://site.example/reponse#replies"');
    expect(String(sent[0]?.body["html"])).toContain(
      "Camille, il nous manque encore votre réponse.",
    );
    expect(JSON.stringify(sent[1]?.body)).toContain(
      "Pensez à répondre. Camille, we are still missing your reply.",
    );
    expect(JSON.stringify(sent[1]?.body)).toContain("https://site.example/reponse#replies");
    // Its recipients are fixed: it is no longer a programmed message, the later one still is.
    expect(tables["wedding_sends"]?.map((send) => [send["id"], send["scheduled_at"]])).toEqual([
      ["due", null],
      ["later", future],
    ]);
    // A second run finds nothing new to do, even though someone else now owes an answer.
    tables["wedding_guests"]?.push({ id: "p2", name: "Alex", group_id: "g2" });
    tables["event_eligibility"]?.push({ guest_id: "p2", event_id: "e1" });
    tables["invitation_recipients"]?.push({
      id: "r2",
      group_id: "g2",
      sign_in_email: "alex@example.com",
      preferred_language: "fr",
      revoked_at: null,
    });
    expect(await runDueSends(db, "https://autre.example")).toEqual({
      planned: 0,
      sent: 0,
      failed: 0,
      remaining: 0,
    });
    expect(sent).toHaveLength(2);
  });

  it("notes that nobody was left to remind", async () => {
    connect();
    services();
    const tables = world({
      wedding_sends: [programmed(past)],
      wedding_responses: [{ guest_id: "p1", event_id: "e1", attending: false, group_id: groupId }],
    });
    const run = await runDueSends(fakeDb(tables), "https://site.example");
    expect(run).toEqual({ planned: 1, sent: 0, failed: 0, remaining: 0 });
    expect(tables["wedding_deliveries"]).toMatchObject([
      { send_id: "due", status: "skipped", reason: nobodyReason },
    ]);
  });

  it("carries on a send that was left waiting, a few messages per run", async () => {
    connect();
    const sent = services();
    const tables = world({
      wedding_sends: [{ ...programmed(past, "announcement"), scheduled_at: null, id: "s1" }],
      wedding_contacts: Array.from({ length: 7 }, (_, index) => ({
        id: `c${index}`,
        group_id: groupId,
        channel: "email",
        destination: `invite${index}@example.com`,
        consent_at: null,
        opted_out: false,
      })),
      wedding_deliveries: Array.from({ length: 7 }, (_, index) => ({
        id: `d${index}`,
        send_id: "s1",
        channel: "email",
        destination: `invite${index}@example.com`,
        status: "queued",
        reason: null,
        provider_id: null,
      })),
    });
    const db = fakeDb(tables);
    expect(await runDueSends(db, "https://site.example")).toEqual({
      planned: 0,
      sent: 5,
      failed: 0,
      remaining: 2,
    });
    expect(await runDueSends(db, "https://site.example")).toMatchObject({ sent: 2, remaining: 0 });
    expect(sent).toHaveLength(7);
  });
});

describe("A message with an audience", () => {
  const channels = ["email", "whatsapp"] as ("email" | "whatsapp")[];
  // Camille signs in for the group, in French; Alex gave a number that agreed; Sam gave
  // nothing; Noa gave an address. The group reads English.
  const family = (extra: Record<string, Row[]> = {}) =>
    world({
      wedding_guests: [
        { id: "p1", name: "Camille", group_id: groupId, email: "", whatsapp: "" },
        { id: "p2", name: "Alex", group_id: groupId, email: "", whatsapp: "+33611111111" },
        { id: "p3", name: "Sam", group_id: groupId, email: "", whatsapp: "" },
        { id: "p4", name: "Noa", group_id: groupId, email: "a@example.com", whatsapp: "" },
      ],
      event_eligibility: ["p1", "p2", "p3", "p4"].map((guest_id) => ({
        guest_id,
        event_id: "e1",
      })),
      wedding_responses: [{ guest_id: "p4", event_id: "e1", attending: true, group_id: groupId }],
      ...extra,
    });
  const texts = {
    fr: { subject: "Dress code", body: "Bonjour,\n\nle dress code est en ligne." },
    en: { subject: "Dress code is out", body: "Hello,\n\nthe dress code is online." },
  };

  it("writes to each person at their own address or number, and names the others to who stands for the group", async () => {
    const plan = await audiencePlan(fakeDb(family()), { channels }, everyone, true, "fr");
    expect(plan.destinations).toEqual([
      {
        channel: "email",
        destination: "camille@example.com",
        status: "queued",
        manual: false,
        reason: "Pour : cette personne, Sam [sans coordonnées] [écrit à Camille]",
        language: "fr",
        line: "Ce message s’adresse à vous ainsi qu’à Sam. Nous n’avons pas de coordonnées pour leur écrire directement : merci de le leur transmettre.",
      },
      {
        channel: "whatsapp",
        destination: "+33611111111",
        status: "queued",
        manual: false,
        reason: "Pour : cette personne [écrit à Alex]",
        language: "en",
        line: "",
      },
      {
        channel: "email",
        destination: "a@example.com",
        status: "queued",
        manual: false,
        reason: "Pour : cette personne [écrit à Noa]",
        language: "en",
        line: "",
      },
    ]);
    expect(plan.groupIds).toEqual([groupId]);
    expect(plan.reach).toEqual({
      people: 4,
      places: 0,
      direct: ["Camille", "Alex", "Noa"],
      relayed: ["Sam"],
      unreachable: [],
    });
    // The same through messagePlan, which only gives the destinations.
    const same = await messagePlan(
      fakeDb(family()),
      { ...announcement, groups: [], audience: everyone },
      true,
    );
    expect(same).toEqual(plan.destinations);
  });

  it("keeps to the people the audience means, and says what is missing to those who owe a reply", async () => {
    // Those who said yes to the dinner: Noa alone.
    const yes = await audiencePlan(
      fakeDb(family()),
      { channels },
      { ...everyone, event: "e1" },
      true,
    );
    expect(yes.destinations.map((d) => [d.destination, d.reason])).toEqual([
      ["a@example.com", "Pour : cette personne [écrit à Noa]"],
    ]);
    // Sam alone, who gave nothing: Camille receives it for him, and is not thanked for a reply.
    const one = await audiencePlan(
      fakeDb(family()),
      { channels },
      { ...everyone, scope: "guests", guests: ["p3"] },
      true,
    );
    expect(one.destinations.map((d) => [d.destination, d.reason, d.line])).toEqual([
      [
        "camille@example.com",
        "Pour : Sam [sans coordonnées] [écrit à Camille]",
        "Ce message s’adresse à Sam. Nous n’avons pas de coordonnées pour leur écrire directement : merci de le leur transmettre.",
      ],
    ]);
    // Reply missing: a reminder, with its own note and sentence.
    const missing = await audiencePlan(
      fakeDb(family()),
      { channels },
      { ...everyone, reply: "missing" },
      false,
    );
    expect(missing.destinations.map((d) => [d.destination, d.status, d.reason, d.line])).toEqual([
      [
        "camille@example.com",
        "queued",
        "Manque : sa réponse, Sam [sans coordonnées] [écrit à Camille]",
        "Camille, il nous manque encore votre réponse, ainsi que celle de Sam. Nous n’avons pas de coordonnées pour leur écrire directement.",
      ],
      [
        "+33611111111",
        "skipped",
        `${manualWhatsApp} · Manque : sa réponse [écrit à Alex]`,
        "Alex, we are still missing your reply.",
      ],
    ]);
    expect(missing.reach).toMatchObject({
      people: 3,
      direct: ["Camille", "Alex"],
      relayed: ["Sam"],
    });
    // Nobody: no destination, and no group.
    const nobody = await audiencePlan(
      fakeDb(family()),
      { channels },
      { ...everyone, scope: "groups", groups: [] },
      true,
    );
    expect(nobody).toMatchObject({ destinations: [], groupIds: [] });
  });

  it("respects an address that asked for nothing more, except for a reminder owed to who signs in", async () => {
    const stopped = () =>
      family({
        wedding_contacts: [
          {
            id: "c9",
            group_id: groupId,
            channel: "email",
            destination: "Camille@example.com",
            consent_at: null,
            opted_out: true,
          },
        ],
      });
    const news = await audiencePlan(fakeDb(stopped()), { channels: ["email"] }, everyone, true);
    expect(news.destinations.map((d) => [d.destination, d.status, d.reason])).toEqual([
      [
        "camille@example.com",
        "skipped",
        "Désinscrit · Pour : cette personne, Alex, Sam [sans coordonnées] [écrit à Camille]",
      ],
      ["a@example.com", "queued", "Pour : cette personne [écrit à Noa]"],
    ]);
    const reminder = await audiencePlan(
      fakeDb(stopped()),
      { channels: ["email"] },
      { ...everyone, reply: "missing" },
      true,
    );
    expect(reminder.destinations.map((d) => [d.destination, d.status])).toEqual([
      ["camille@example.com", "queued"],
    ]);
  });

  const stored = (rows: Row[], kind = "announcement@dresscode") =>
    family({
      wedding_sends: [
        {
          id: "s1",
          subject: "Dress code",
          body: writeStoredMessage(texts, everyone),
          kind,
          group_ids: [groupId],
          channels,
          dry_run: false,
          scheduled_at: null,
        },
      ],
      wedding_deliveries: rows.map((row, index) => ({
        id: `d${index + 1}`,
        send_id: "s1",
        status: "queued",
        provider_id: null,
        ...row,
      })),
    });

  it("sends each reader the text of their language, with the sentence written for them, to the page chosen", async () => {
    connect();
    const sent = services();
    const tables = stored([
      {
        channel: "email",
        destination: "camille@example.com",
        reason: "Pour : cette personne, Sam [sans coordonnées] [écrit à Camille]",
      },
      {
        channel: "email",
        destination: "a@example.com",
        reason: "Pour : cette personne [écrit à Noa]",
      },
      {
        channel: "whatsapp",
        destination: "+33611111111",
        reason: "Pour : cette personne [écrit à Alex]",
      },
    ]);
    const step = await processSend(fakeDb(tables), "s1", "https://site.example");
    expect(step).toMatchObject({ sent: 3, failed: 0, remaining: 0 });
    const [french, english, chat] = sent;
    // Camille signs in in French: French text, and she is told the message is for Sam too.
    expect(french?.body).toMatchObject({ to: ["camille@example.com"], subject: "Dress code" });
    expect(String(french?.body["html"])).toContain("le dress code est en ligne.");
    expect(String(french?.body["html"])).toContain("Ce message s’adresse à vous ainsi qu’à Sam.");
    expect(String(french?.body["html"])).toContain(">Dress code&nbsp;&nbsp;→</a>");
    // No personal link can be made here: the page chosen opens behind the sign-in.
    expect(String(french?.body["html"])).toContain('href="https://site.example/reponse#dresscode"');
    // Noa's address belongs to a group that reads English: English text, nothing added.
    expect(english?.body).toMatchObject({ to: ["a@example.com"], subject: "Dress code is out" });
    expect(String(english?.body["html"])).toContain("the dress code is online.");
    expect(String(english?.body["html"])).not.toContain("This message is for");
    expect(JSON.stringify(chat?.body)).toContain("Hello, the dress code is online.");
    // The body kept for the send is never what a guest reads.
    for (const message of sent) expect(JSON.stringify(message.body)).not.toContain('"v":2');
  });

  it("reads an address the administrators typed for a guest in the language of that guest's group", async () => {
    connect();
    const sent = services();
    const tables = stored([{ channel: "email", destination: "Lou@example.com", reason: null }]);
    // Lou's address was typed on the guests' page: no contact row was ever written for it.
    tables["wedding_guests"]?.push({
      id: "p5",
      name: "Lou",
      group_id: groupId,
      email: "lou@example.com",
      whatsapp: "",
    });
    await processSend(fakeDb(tables), "s1", "https://site.example");
    expect(sent[0]?.body).toMatchObject({ to: ["Lou@example.com"], subject: "Dress code is out" });
  });

  it("keeps who a message speaks of when it fails, so that a retry says the same", async () => {
    connect();
    services(() => Response.json({ error: { message: "Refusé", code: 131037 } }, { status: 400 }));
    const tables = stored([
      {
        channel: "whatsapp",
        destination: "+33611111111",
        reason: "Pour : cette personne, Sam [sans coordonnées] [écrit à Alex]",
      },
    ]);
    await processSend(fakeDb(tables), "s1", "https://site.example");
    const failed = tables["wedding_deliveries"]?.[0];
    expect(failed).toMatchObject({ status: "failed" });
    expect(String(failed?.["reason"])).toMatch(
      /code 131037.* · Pour : cette personne, Sam \[sans coordonnées\] \[écrit à Alex\]$/,
    );
    expect(deliveryNote(String(failed?.["reason"]))).toBe(
      "Pour : cette personne, Sam [sans coordonnées] [écrit à Alex]",
    );
    expect(deliveryNote("Refusé")).toBe("");
    expect(deliveryNote(null)).toBe("");
    expect(deliveryNote("Envoi interrompu · Manque : sa réponse")).toBe("Manque : sa réponse");
  });

  it("finds the people of a programmed message when its time has come, not when it was written", async () => {
    connect();
    const sent = services();
    const past = new Date(Date.now() - 60_000).toISOString();
    const tables = family({
      // Written when nobody had replied, for a group since removed from the audience's reach.
      wedding_sends: [
        {
          id: "due",
          subject: "Votre réponse",
          body: writeStoredMessage(
            { fr: { subject: "Votre réponse", body: "Pensez à répondre." } },
            { ...everyone, reply: "missing" },
          ),
          kind: "reminder",
          group_ids: [],
          channels: ["email"],
          dry_run: false,
          scheduled_at: past,
        },
      ],
      // Since then Camille and Alex have replied: only Sam is still awaited.
      wedding_responses: [
        { guest_id: "p4", event_id: "e1", attending: true, group_id: groupId },
        { guest_id: "p1", event_id: "e1", attending: true, group_id: groupId },
        { guest_id: "p2", event_id: "e1", attending: false, group_id: groupId },
      ],
    });
    const run = await runDueSends(fakeDb(tables), "https://site.example");
    expect(run).toEqual({ planned: 1, sent: 1, failed: 0, remaining: 0 });
    expect(tables["wedding_sends"]?.[0]).toMatchObject({
      group_ids: [groupId],
      scheduled_at: null,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toMatchObject({ to: ["camille@example.com"], subject: "Votre réponse" });
    expect(String(sent[0]?.body["html"])).toContain(
      "Camille, nous avons bien reçu votre réponse, merci ! Il nous manque encore celle de Sam.",
    );
  });
});

describe("Lists longer than one page", () => {
  it("reads every row, a thousand at a time", async () => {
    const rows = Array.from({ length: 2300 }, (_, index) => ({
      id: String(index).padStart(5, "0"),
      send_id: "s1",
    }));
    const db = fakeDb({ wedding_deliveries: rows });
    // One call alone stops at a thousand, silently.
    const single = await db.from("wedding_deliveries").select("*");
    expect(single.data).toHaveLength(1000);
    const all = await allRows((from, to) =>
      db.from("wedding_deliveries").select("*").order("id").range(from, to),
    );
    expect(all).toHaveLength(2300);
    expect(new Set(all.map((row) => row.id)).size).toBe(2300);
  });

  it("reminds everyone who owes an answer, beyond the first thousand invitations to events", async () => {
    // 1 200 guests of other groups come first in the list: the awaited guest is past the first page.
    const others = Array.from({ length: 1200 }, (_, index) => ({
      guest_id: `a${String(index).padStart(5, "0")}`,
      event_id: "e1",
    }));
    const tables = world({ event_eligibility: [...others, { guest_id: "p1", event_id: "e1" }] });
    const plan = await messagePlan(
      fakeDb(tables),
      { ...announcement, kind: "reminder", channels: ["email"] },
      false,
    );
    expect(plan.map((d) => d.destination)).toEqual(["camille@example.com"]);
  });
});

describe("The sign-in account behind an invited address", () => {
  beforeEach(() => {
    for (const call of Object.values(accounts)) call.mockReset();
  });

  it("is created the first time it is needed", async () => {
    accounts.createUser.mockResolvedValue({ data: { user: { id: "u-new" } }, error: null });
    expect(await recipientAccount({ user_id: null, sign_in_email: "camille@example.com" })).toBe(
      "u-new",
    );
    expect(accounts.createUser).toHaveBeenCalledExactlyOnceWith({
      email: "camille@example.com",
      email_confirm: false,
    });
  });

  it("is found when the address already has one", async () => {
    accounts.createUser.mockResolvedValue({ data: { user: null }, error: { message: "exists" } });
    accounts.listUsers.mockResolvedValue({
      data: { users: [{ id: "u-old", email: "Camille@Example.com" }] },
      error: null,
    });
    expect(await recipientAccount({ user_id: null, sign_in_email: "camille@example.com" })).toBe(
      "u-old",
    );
  });

  it("is refused when it no longer carries the recipient's address", async () => {
    accounts.getUserById.mockResolvedValue({
      data: { user: { id: "u1", email: "ancienne@example.com" } },
      error: null,
    });
    await expect(
      recipientAccount({ user_id: "u1", sign_in_email: "camille@example.com" }),
    ).rejects.toThrow("L’adresse de cet accès a changé");
    accounts.getUserById.mockResolvedValue({
      data: { user: { id: "u1", email: "camille@example.com" } },
      error: null,
    });
    expect(await recipientAccount({ user_id: "u1", sign_in_email: "camille@example.com" })).toBe(
      "u1",
    );
    expect(accounts.createUser).not.toHaveBeenCalled();
  });
});

describe("Contact details an administrator writes for a guest", () => {
  const guestRow = (tables: Record<string, Row[]>) => tables["wedding_guests"]?.[0] ?? {};
  const contacts = (tables: Record<string, Row[]>) =>
    (tables["wedding_contacts"] ?? []).map((c) => [
      c["channel"],
      c["destination"],
      !!c["consent_at"],
    ]);
  const blank = { id: "p1", group_id: groupId, email: "", whatsapp: "" };

  it("keeps an address and a number, the number with the word that its owner agreed", async () => {
    const tables = world({ wedding_contacts: [] });
    await writeGuestContact(
      fakeDb(tables),
      blank,
      { email: " Camille@Example.com ", whatsapp: "06 12 34 56 78", consent: true },
      "admin",
    );
    expect(guestRow(tables)).toMatchObject({
      email: "camille@example.com",
      whatsapp: "+33612345678",
    });
    expect(contacts(tables)).toEqual([
      ["email", "camille@example.com", false],
      ["whatsapp", "+33612345678", true],
    ]);
    expect(tables["wedding_contacts"]?.[1]).toMatchObject({ confirmed_by: "admin" });
  });

  it("refuses a new number without that word, and writes nothing", async () => {
    const tables = world({ wedding_contacts: [] });
    for (const consent of [false, undefined])
      await expect(
        writeGuestContact(
          fakeDb(tables),
          blank,
          { email: "camille@example.com", whatsapp: "+33612345678", consent },
          "admin",
        ),
      ).rejects.toThrow("accord de la personne");
    expect(guestRow(tables)).toMatchObject({ email: "", whatsapp: "" });
    expect(contacts(tables)).toEqual([]);
    await expect(
      writeGuestContact(fakeDb(tables), blank, { whatsapp: "12", consent: true }, "admin"),
    ).rejects.toThrow("Numéro international invalide.");
  });

  it("leaves alone what is left out, clears what is emptied, and never unsubscribes back", async () => {
    const tables = world({
      wedding_contacts: [
        {
          id: "c1",
          group_id: groupId,
          channel: "email",
          destination: "camille@example.com",
          consent_at: null,
          opted_out: true,
        },
        {
          id: "c2",
          group_id: groupId,
          channel: "whatsapp",
          destination: "+33612345678",
          consent_at: null,
          opted_out: true,
        },
      ],
    });
    const before = { ...blank, email: "camille@example.com", whatsapp: "+33612345678" };
    Object.assign(guestRow(tables), before);
    // Nothing given: nothing touched.
    await writeGuestContact(fakeDb(tables), before, {}, "admin");
    // The same number, written again with the agreement: the agreement is recorded, the stop stays.
    await writeGuestContact(
      fakeDb(tables),
      before,
      { whatsapp: "+33612345678", consent: true },
      "admin",
    );
    expect(tables["wedding_contacts"]).toMatchObject([
      { id: "c1", opted_out: true },
      { id: "c2", opted_out: true, confirmed_by: "admin" },
    ]);
    expect(tables["wedding_contacts"]?.[1]?.["consent_at"]).toBeTruthy();
    expect(tables["wedding_contacts"]).toHaveLength(2);
    // The address is emptied, the number left out.
    await writeGuestContact(fakeDb(tables), before, { email: "" }, "admin");
    expect(guestRow(tables)).toMatchObject({ email: "", whatsapp: "+33612345678" });
  });
});

describe("A recipient's personal link", () => {
  const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
  const account = () => {
    for (const call of Object.values(accounts)) call.mockReset();
    accounts.createUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    accounts.getUserById.mockResolvedValue({
      data: { user: { id: "u1", email: "camille@example.com" } },
      error: null,
    });
  };
  const recipient = (tables: Record<string, Row[]>) => tables["invitation_recipients"]?.[0] ?? {};

  it("is the same in every message, and only its fingerprint is kept", async () => {
    account();
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = "cle-du-serveur";
    const tables = world();
    const db = fakeDb(tables);
    const first = await personalToken(db, "r1");
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    // What is stored is what the link is looked up by, never the link itself.
    expect(recipient(tables)).toMatchObject({ user_id: "u1", token_hash: sha256(first) });
    expect(JSON.stringify(tables)).not.toContain(first);
    // A later message hands out the same link: the earlier message keeps working,
    // and the sessions opened with it stay open.
    expect(await personalToken(db, "r1")).toBe(first);
    expect(recipient(tables)["access_valid_after"]).toBe("2026-01-01T00:00:00.000Z");
    // It cannot be worked out without the server's own key.
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = "autre-cle";
    expect(await personalToken(fakeDb(world()), "r1")).not.toBe(first);
    delete process.env["SUPABASE_SERVICE_ROLE_KEY"];
    await expect(personalToken(fakeDb(world()), "r1")).rejects.toThrow(
      "Lien personnel indisponible.",
    );
  });

  it("replaces once a link made before links were worked out", async () => {
    account();
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = "cle-du-serveur";
    const tables = world();
    Object.assign(recipient(tables), { user_id: "u1", token_hash: "f".repeat(64) });
    const token = await personalToken(fakeDb(tables), "r1");
    expect(recipient(tables)).toMatchObject({
      token_hash: sha256(token),
      access_valid_after: "2026-01-01T00:00:00.000Z",
    });
  });

  it("changes when the administrators ask for a new one, which closes the old one", async () => {
    account();
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = "cle-du-serveur";
    const tables = world();
    const db = fakeDb(tables);
    const before = await personalToken(db, "r1");
    const renewed = await issuePersonalToken(db, "r1");
    expect(renewed).not.toBe(before);
    expect(recipient(tables)).toMatchObject({ token_hash: sha256(renewed), revoked_at: null });
    // Sessions opened before this instant are closed with the old link.
    expect(Date.parse(String(recipient(tables)["access_valid_after"]))).toBeGreaterThan(
      Date.parse("2026-01-01T00:00:00.000Z"),
    );
    // From then on, messages carry the new link.
    expect(await personalToken(db, "r1")).toBe(renewed);
  });

  /** The database with a private storage beside it: the files kept, by their path. */
  const withStorage = (tables: Record<string, Row[]>, files = new Set<string>()) => {
    const storage = {
      from: () => ({
        list: async (folder: string) => ({
          data: [...files]
            .filter((path) => path.startsWith(`${folder}/`))
            .map((path) => ({ name: path.slice(folder.length + 1) })),
          error: null,
        }),
        upload: async (path: string) => {
          files.add(path);
          return { data: { path }, error: null };
        },
        remove: async (paths: string[]) => {
          paths.forEach((path) => files.delete(path));
          return { data: null, error: null };
        },
      }),
    };
    return { db: Object.assign(fakeDb(tables), { storage }) as ReturnType<typeof fakeDb>, files };
  };

  it("is opened by its short form: the group's name and its four characters", async () => {
    account();
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = "cle-du-serveur";
    const tables = world();
    const { db, files } = withStorage(tables);
    // A link that was never handed out opens nothing, whatever its code would be.
    expect(await shortLinkHolder(db, "famille-eloi-test", "aaaa")).toBeNull();
    files.clear();
    const token = await personalToken(db, "r1");
    const code = shortCode(token);
    // Nor does the code of a link the database does not hold as this access's current one.
    const kept = recipient(tables)["token_hash"];
    recipient(tables)["token_hash"] = "f".repeat(64);
    expect(await shortLinkHolder(db, "famille-eloi-test", code)).toBeNull();
    recipient(tables)["token_hash"] = kept;
    files.clear();
    const holder = await shortLinkHolder(db, "famille-eloi-test", code);
    expect(holder).toMatchObject({ id: "r1", user_id: "u1", token_hash: sha256(token) });
    // The right code leaves no trace; under another group's name it opens nothing and is counted.
    expect(files.size).toBe(0);
    expect(await shortLinkHolder(db, "famille-autre", code)).toBeNull();
    expect([...files].map((path) => path.split("/").slice(0, 3).join("/")).sort()).toEqual([
      "system/link-tries/all",
      "system/link-tries/g-famille-autre",
    ]);
  });

  it("stops working once the link is renewed, the access revoked, or short links switched off", async () => {
    account();
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = "cle-du-serveur";
    const tables = world();
    const { db } = withStorage(tables);
    const before = shortCode(await personalToken(db, "r1"));
    const after = shortCode(await issuePersonalToken(db, "r1"));
    expect(after).not.toBe(before);
    expect(await shortLinkHolder(db, "famille-eloi-test", before)).toBeNull();
    expect(await shortLinkHolder(db, "famille-eloi-test", after)).toMatchObject({ id: "r1" });
    const off = withStorage(world({}, { ...ready, short_links: false }));
    const code = shortCode(await personalToken(off.db, "r1"));
    expect(await shortLinkHolder(off.db, "famille-eloi-test", code)).toBeNull();
    // Switched off, nothing is even counted.
    expect(off.files.size).toBe(0);
    recipient(tables)["revoked_at"] = "2026-02-01T00:00:00.000Z";
    expect(await shortLinkHolder(db, "famille-eloi-test", after)).toBeNull();
  });

  it("lets a few wrong codes through in an hour, then waits, even for the right one", async () => {
    account();
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = "cle-du-serveur";
    const tables = world();
    const { db, files } = withStorage(tables);
    const code = shortCode(await personalToken(db, "r1"));
    const wrong = code === "aaaa" ? "bbbb" : "aaaa";
    const now = 1_800_000_000_000;
    for (let i = 0; i < linkTries.perGroup; i++)
      expect(await shortLinkHolder(db, "famille-eloi-test", wrong, now + i)).toBeNull();
    expect(files.size).toBe(linkTries.perGroup * 2);
    // The group's tries are used up: the right code waits too, and nothing more is counted.
    expect(await shortLinkHolder(db, "famille-eloi-test", code, now + 10)).toBeNull();
    expect(files.size).toBe(linkTries.perGroup * 2);
    // An hour later the tries are forgotten, and the link opens again.
    const later = now + linkTries.window + 10;
    expect(await shortLinkHolder(db, "famille-eloi-test", code, later)).toMatchObject({ id: "r1" });
    expect(files.size).toBe(0);
  });

  it("lets a few wrong sign-in codes through for an address, then waits, even for the right one", async () => {
    const { db, files } = withStorage(world());
    const now = 1_800_000_000_000;
    const wrong = vi.fn(async () => null);
    const right = vi.fn(async () => ({ access_token: "a", refresh_token: "r" }));
    for (let i = 0; i < attemptLimits.code.perKey; i++)
      expect(await guardedCode(db, "Camille@Example.com", wrong, now + i)).toBeNull();
    expect(wrong).toHaveBeenCalledTimes(attemptLimits.code.perKey);
    // The address is counted whatever its capitals, and never written where attempts are kept.
    expect(await guardedCode(db, " camille@example.com ", right, now + 10)).toBeNull();
    expect(right).not.toHaveBeenCalled();
    expect([...files].join(" ")).not.toContain("camille");
    expect([...files].every((path) => path.startsWith("system/tries-code/"))).toBe(true);
    // Another address is not held back by it, and a right code leaves no trace.
    const before = files.size;
    expect(await guardedCode(db, "alex@example.com", right, now + 10)).toEqual({
      access_token: "a",
      refresh_token: "r",
    });
    expect(files.size).toBe(before);
    // An hour later the address may try again.
    expect(
      await guardedCode(db, "camille@example.com", right, now + attemptWindow + 10),
    ).not.toBeNull();
  });

  it("counts every code asked for, and stops sending past the limit of the hour", async () => {
    const { db } = withStorage(world());
    const now = 1_800_000_000_000;
    for (let i = 0; i < attemptLimits.ask.perKey; i++)
      expect(await mayAskCode(db, "+33612345678", now + i)).toBe(true);
    expect(await mayAskCode(db, "+33612345678", now + 10)).toBe(false);
    expect(await mayAskCode(db, "+33698765432", now + 10)).toBe(true);
    expect(await mayAskCode(db, "+33612345678", now + attemptWindow + 10)).toBe(true);
    // The whole site waits too once requests pile up across addresses.
    const flood = withStorage(world());
    for (let i = 0; i < attemptLimits.ask.overall; i++)
      await noteAttempt(flood.db, "ask", await attemptKey(`x${i}@example.com`), now + i);
    expect(await mayAskCode(flood.db, "nouveau@example.com", now + 100)).toBe(false);
  });

  it("waits for the whole site once wrong codes pile up across groups", async () => {
    account();
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = "cle-du-serveur";
    const { db } = withStorage(world());
    const code = shortCode(await personalToken(db, "r1"));
    const now = 1_800_000_000_000;
    for (let i = 0; i < linkTries.overall; i++) await noteLinkTry(db, `famille-${i}`, now + i);
    expect(await linkTriesExceeded(db, "famille-eloi-test", now + 100)).toBe(true);
    expect(await shortLinkHolder(db, "famille-eloi-test", code, now + 100)).toBeNull();
    expect(await linkTriesExceeded(db, "famille-eloi-test", now + linkTries.window + 100)).toBe(
      false,
    );
  });

  const sendTo = async (settings: Row, kind = "announcement@travel") => {
    account();
    connect();
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = "cle-du-serveur";
    const sent = services();
    const tables = world(
      {
        wedding_sends: [
          {
            id: "s1",
            subject: "Nouvelles",
            body: "Bonjour",
            kind,
            group_ids: [groupId],
            channels: ["email", "whatsapp"],
            dry_run: false,
            scheduled_at: null,
          },
        ],
        wedding_deliveries: [
          { channel: "email", destination: "camille@example.com" },
          { channel: "email", destination: "a@example.com" },
          { channel: "whatsapp", destination: "+33611111111" },
        ].map((row, index) => ({
          id: `d${index + 1}`,
          send_id: "s1",
          status: "queued",
          reason: null,
          provider_id: null,
          ...row,
        })),
      },
      settings,
    );
    const step = await processSend(fakeDb(tables), "s1", "https://site.example");
    expect(step).toMatchObject({ sent: 3, failed: 0 });
    return { sent, token: await personalToken(fakeDb(tables), "r1") };
  };

  it("opens the page of the message, signed in, from every address and number of the group", async () => {
    const { sent, token } = await sendTo(ready);
    // The link is short: the group's name as an address writes it, and four characters.
    const link = `https://site.example/invite/famille-eloi-test/${shortCode(token)}#travel`;
    expect(shortCode(token)).toMatch(/^[a-z2-9]{4}$/);
    // The sign-in address, an address the group gave, and a number the group gave.
    expect(String(sent[0]?.body["html"])).toContain(`href="${link}"`);
    expect(String(sent[0]?.body["html"])).toContain(">Venir et séjourner&nbsp;&nbsp;→</a>");
    expect(String(sent[0]?.body["html"])).toContain("Votre lien est personnel");
    expect(String(sent[1]?.body["html"])).toContain(`href="${link}"`);
    expect(JSON.stringify(sent[2]?.body)).toContain(link);
    // The long link never appears beside it.
    expect(JSON.stringify(sent.map((message) => message.body))).not.toContain(token);
  });

  it("writes the long link when short links are switched off", async () => {
    const { sent, token } = await sendTo({ ...ready, short_links: false });
    const link = `https://site.example/lien/${token}#travel`;
    expect(String(sent[0]?.body["html"])).toContain(`href="${link}"`);
    expect(JSON.stringify(sent[2]?.body)).toContain(link);
    expect(JSON.stringify(sent.map((message) => message.body))).not.toContain("/invite/");
  });

  it("writes the group's name large, and shows the illustration chosen for the e-mails", async () => {
    const plain = await sendTo(ready);
    expect(String(plain.sent[0]?.body["html"])).toContain(">Famille Éloi-Test</p>");
    expect(String(plain.sent[0]?.body["html"])).not.toContain("<img");
    const picture = "mail/12345678-aaaa-4bbb-8ccc-1234567890ab";
    const { sent } = await sendTo({ ...ready, mail_image: { path: picture, type: "image/jpeg" } });
    expect(String(sent[0]?.body["html"])).toContain(
      '<img src="https://site.example/api/public/mail-image?v=12345678"',
    );
    // Where the picture is kept never leaves the site.
    expect(JSON.stringify(sent.map((message) => message.body))).not.toContain(picture);
  });

  it("keeps the sign-in for addresses and numbers the group gave, when the settings say so", async () => {
    const { sent, token } = await sendTo({ ...ready, contact_links: false });
    // The person who signs in still gets their own link.
    expect(String(sent[0]?.body["html"])).toContain(
      `href="https://site.example/invite/famille-eloi-test/${shortCode(token)}#travel"`,
    );
    for (const message of [sent[1], sent[2]]) {
      expect(JSON.stringify(message?.body)).toContain("https://site.example/reponse#travel");
      expect(JSON.stringify(message?.body)).not.toContain("/lien/");
      expect(JSON.stringify(message?.body)).not.toContain("/invite/");
    }
    // (Written in the group's language: this address is not a sign-in one.)
    expect(String(sent[1]?.body["html"])).toContain("Sign in with the e-mail address");
  });

  it("still sends a message whose link cannot be made, but never an invitation", async () => {
    account();
    connect();
    const sent = services();
    const queue = (kind: string) =>
      world({
        wedding_sends: [
          {
            id: "s1",
            subject: "Nouvelles",
            body: "Bonjour",
            kind,
            group_ids: [groupId],
            channels: ["email"],
            dry_run: false,
            scheduled_at: null,
          },
        ],
        wedding_deliveries: [
          {
            id: "d1",
            send_id: "s1",
            channel: "email",
            destination: "camille@example.com",
            status: "queued",
            reason: null,
            provider_id: null,
          },
        ],
      });
    // No server key here: no link can be worked out.
    const reminder = queue("reminder");
    expect(await processSend(fakeDb(reminder), "s1", "https://site.example")).toMatchObject({
      sent: 1,
      failed: 0,
    });
    expect(String(sent[0]?.body["html"])).toContain('href="https://site.example/reponse#replies"');
    const invitation = queue("invitation");
    expect(await processSend(fakeDb(invitation), "s1", "https://site.example")).toMatchObject({
      sent: 0,
      failed: 1,
    });
    expect(invitation["wedding_deliveries"]?.[0]).toMatchObject({
      status: "failed",
      reason: "Lien personnel indisponible.",
    });
    expect(sent).toHaveLength(1);
  });
});

describe("The addresses the services call", () => {
  const access = (tables: Record<string, Row[]>) => async () => fakeDb(tables);
  const delivery = (extra: Row) => ({
    id: "d1",
    send_id: "s1",
    channel: "email",
    destination: "a@example.com",
    status: "sent",
    reason: null,
    provider_id: "re_1",
    ...extra,
  });
  const mailRequest = (payload: Row, sign = true) => {
    const body = JSON.stringify(payload);
    const proof = signedMail(body);
    return new Request("https://site.example/api/public/hooks/resend", {
      method: "POST",
      body,
      headers: sign
        ? {
            "svix-id": proof.id,
            "svix-timestamp": proof.timestamp,
            "svix-signature": proof.signature,
          }
        : {},
    });
  };

  it("marks an e-mail as received, then as rejected, and never goes backwards", async () => {
    process.env["RESEND_WEBHOOK_SECRET"] = mailSecret;
    const tables = { wedding_deliveries: [delivery({})] };
    const delivered = { type: "email.delivered", data: { email_id: "re_1" } };
    expect((await handleMailHook(mailRequest(delivered), access(tables))).status).toBe(200);
    expect(tables.wedding_deliveries[0]).toMatchObject({ status: "delivered", reason: null });
    const bounced = {
      type: "email.bounced",
      data: { email_id: "re_1", bounce: { message: "Boîte pleine" } },
    };
    await handleMailHook(mailRequest(bounced), access(tables));
    expect(tables.wedding_deliveries[0]).toMatchObject({
      status: "failed",
      reason: "Rejeté par la messagerie du destinataire : Boîte pleine",
    });
    // The same "delivered" notification arriving again, late, changes nothing.
    await handleMailHook(mailRequest(delivered), access(tables));
    expect(tables.wedding_deliveries[0]).toMatchObject({ status: "failed" });
  });

  it("refuses an unsigned notification without touching the database", async () => {
    const reach = vi.fn();
    const request = () =>
      mailRequest({ type: "email.delivered", data: { email_id: "re_1" } }, false);
    expect((await handleMailHook(request(), reach)).status).toBe(503);
    process.env["RESEND_WEBHOOK_SECRET"] = mailSecret;
    expect((await handleMailHook(request(), reach)).status).toBe(401);
    expect(reach).not.toHaveBeenCalled();
  });

  it("marks a WhatsApp message as received and stops writing to a number that answered STOP", async () => {
    process.env["WHATSAPP_API_KEY"] = "cle-whatsapp";
    const tables = {
      wedding_deliveries: [
        delivery({ channel: "whatsapp", destination: "+33611111111", provider_id: "wamid.1" }),
      ],
      wedding_contacts: [
        { id: "c2", channel: "whatsapp", destination: "+33611111111", opted_out: false },
        { id: "c4", channel: "whatsapp", destination: "+33633333333", opted_out: false },
      ],
    };
    const body = JSON.stringify({
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [{ id: "wamid.1", status: "read" }],
                messages: [{ from: "33611111111", type: "text", text: { body: "STOP" } }],
              },
            },
          ],
        },
      ],
    });
    const request = (headers: Record<string, string>) =>
      new Request("https://site.example/api/public/whatsapp/webhook", {
        method: "POST",
        body,
        headers,
      });
    const unsigned = await handleWhatsAppHook(request({}), access(tables));
    expect(unsigned.status).toBe(401);
    const forged = signedWhatsApp(body, "autre cle");
    expect((await handleWhatsAppHook(request(forged), access(tables))).status).toBe(401);
    const old = signedWhatsApp(body, "cle-whatsapp", Date.now() - 6 * 60_000);
    expect((await handleWhatsAppHook(request(old), access(tables))).status).toBe(401);
    expect(tables.wedding_deliveries[0]).toMatchObject({ status: "sent" });
    expect((await handleWhatsAppHook(request(signedWhatsApp(body)), access(tables))).status).toBe(
      200,
    );
    expect(tables.wedding_deliveries[0]).toMatchObject({ status: "delivered" });
    expect(tables.wedding_contacts.map((c) => c.opted_out)).toEqual([true, false]);
  });

  it("lets the site's own scheduler in with its key, and nobody else", async () => {
    const key = "k".repeat(40);
    const call = (authorization?: string) =>
      new Request("https://site.example/api/public/jobs/sends", {
        method: "POST",
        ...(authorization ? { headers: { authorization } } : {}),
      });
    expect(await carriesJobKey(call(`Bearer ${key}`), key)).toBe(true);
    expect(await carriesJobKey(call(`Bearer ${key}x`), key)).toBe(false);
    expect(await carriesJobKey(call(`Bearer ${key.slice(1)}`), key)).toBe(false);
    expect(await carriesJobKey(call(key), key)).toBe(false);
    expect(await carriesJobKey(call(), key)).toBe(false);
    // No key set, or one too short to be safe: nothing opens the job this way.
    expect(await carriesJobKey(call("Bearer "), "")).toBe(false);
    expect(await carriesJobKey(call("Bearer court"), "court")).toBe(false);
  });

  it("runs the scheduled job only for a caller the scheduler's check lets through", async () => {
    const reach = vi.fn();
    const request = new Request("https://site.example/api/public/jobs/sends", { method: "POST" });
    const refused = await handleSendsJob(
      request,
      reach,
      async () => new Response("Unauthorized", { status: 401 }),
    );
    expect(refused.status).toBe(401);
    expect(reach).not.toHaveBeenCalled();
    const accepted = await handleSendsJob(request, access(world()), async () => null);
    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toEqual({ planned: 0, sent: 0, failed: 0, remaining: 0 });
  });

  it("notes the scheduler's visit once the job has run, and never for a caller turned away", async () => {
    const upload = vi.fn().mockResolvedValue({ data: {}, error: null });
    const visited = async () =>
      Object.assign(fakeDb(world()), {
        storage: { from: () => ({ upload }) },
      }) as never;
    const request = new Request("https://site.example/api/public/jobs/sends", { method: "POST" });
    await handleSendsJob(request, visited, async () => new Response("no", { status: 401 }));
    expect(upload).not.toHaveBeenCalled();
    const accepted = await handleSendsJob(request, visited, async () => null);
    expect(accepted.status).toBe(200);
    expect(upload).toHaveBeenCalledExactlyOnceWith("system/sends-job", expect.any(Blob), {
      upsert: true,
      contentType: "text/plain",
    });
  });
});
