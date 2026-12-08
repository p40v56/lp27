// The three addresses the site answers to without anyone being signed in:
// the mail service and WhatsApp reporting what became of a message, and the
// scheduled job that sends what is waiting. Each proves who is calling before
// anything is read or written; the caller hands in the server's database access.
import {
  readMailEvent,
  readWhatsAppEvents,
  verifyMailSignature,
} from "./delivery-events";
import { verifyWebhookRequest } from "@lovable.dev/webhooks-js";
import { recordDeliveryChange, recordWhatsAppStops, runDueSends, type Client } from "./sending";

type Access = () => Promise<Client>;

const plain = (text: string, status = 200) =>
  new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/** A notification is small; anything larger is not one. */
const bodyLimit = 500_000;

async function readJson(request: Request) {
  const body = await request.text();
  return body.length > bodyLimit ? null : body;
}

/** The mail service says an e-mail arrived, was delayed, or was rejected. */
export async function handleMailHook(request: Request, access: Access) {
  const secret = process.env["RESEND_WEBHOOK_SECRET"] ?? "";
  if (!secret) return plain("Not configured", 503);
  const body = await readJson(request);
  if (body === null) return plain("Too large", 413);
  const genuine = await verifyMailSignature({
    secret,
    id: request.headers.get("svix-id"),
    timestamp: request.headers.get("svix-timestamp"),
    signature: request.headers.get("svix-signature"),
    body,
  });
  if (!genuine) return plain("Unauthorized", 401);
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return plain("Bad request", 400);
  }
  const change = readMailEvent(payload);
  if (change) await recordDeliveryChange(await access(), "email", change);
  return plain("ok");
}

/** Some WhatsApp notifications (past chats) reach 3 MB. */
const whatsappBodyLimit = 4 * 1024 * 1024;

/**
 * WhatsApp says a message arrived or failed, or passes on a reply such as STOP.
 * Lovable passes on Meta's notification unchanged, signed with the connection's key.
 */
export async function handleWhatsAppHook(request: Request, access: Access) {
  const secret = process.env["WHATSAPP_API_KEY"] ?? "";
  if (!secret) return plain("Not configured", 503);
  let payload: unknown;
  try {
    ({ payload } = await verifyWebhookRequest({
      req: request,
      secret,
      maxBodyBytes: whatsappBodyLimit,
    }));
  } catch (error) {
    const code = error && typeof error === "object" ? Reflect.get(error, "code") : undefined;
    if (code === "body_too_large") return plain("Too large", 413);
    if (code === "invalid_json") return plain("Bad request", 400);
    return plain("Unauthorized", 401);
  }
  const { changes, stops } = readWhatsAppEvents(payload);
  if (changes.length || stops.length) {
    const client = await access();
    for (const change of changes) await recordDeliveryChange(client, "whatsapp", change);
    await recordWhatsAppStops(client, stops);
  }
  return plain("ok");
}

/** The scheduled job: sends what is programmed and due, and carries on what is waiting. */
export async function handleSendsJob(
  request: Request,
  access: Access,
  authenticate: (request: Request) => Promise<Response | null>,
) {
  const refused = await authenticate(request);
  if (refused) return refused;
  try {
    const result = await runDueSends(await access(), new URL(request.url).origin);
    return Response.json(result);
  } catch (error) {
    console.error(error);
    return Response.json(
      { error: error instanceof Error ? error.message : "Envoi impossible." },
      { status: 500 },
    );
  }
}
