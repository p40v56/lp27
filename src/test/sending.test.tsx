import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import {
  awaitingLine,
  composeMail,
  weddingOf,
  linkTarget,
  mailLink,
  readAwaiting,
  readSendKind,
  siteOrigin,
  whatsappLink,
  writeAwaiting,
  writeSendKind,
} from "@/lib/mail";
import { readSettings } from "@/lib/wedding-settings";
import { MessageManager } from "@/components/admin-messages";
import { SendingSetup } from "@/components/admin-sending";
import type { ManagementData } from "@/lib/wedding.functions";

const calls = vi.hoisted(() => ({
  prepare: vi.fn(),
  start: vi.fn(),
  carryOn: vi.fn(),
  retry: vi.fn(),
  test: vi.fn(),
  schedule: vi.fn(),
  cancel: vi.fn(),
  testWhatsApp: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wedding.functions", () => ({
  prepareMessage: calls.prepare,
  startSend: calls.start,
  continueSend: calls.carryOn,
  retrySend: calls.retry,
  sendTestEmail: calls.test,
  scheduleSend: calls.schedule,
  cancelScheduledSend: calls.cancel,
  sendTestWhatsApp: calls.testWhatsApp,
}));

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

function page(ui: ReactNode) {
  return render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
}

beforeEach(() => Object.values(calls).forEach((call) => call.mockReset()));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("E-mail to a guest", () => {
  const base = {
    subject: " Notre mariage ",
    body: "Bonjour <Camille> & Alex,\nvoici votre invitation.\n\nÀ très vite",
    coupleNames: "Léa & Philippe",
  };

  it("carries the personal link behind the invitation button, in the reader's language", () => {
    const link = mailLink("card", "https://lp27.fr", "a".repeat(64));
    expect(link).toBe(`https://lp27.fr/lien/${"a".repeat(64)}`);
    const mail = composeMail({ ...base, kind: "invitation", locale: "en", link });
    expect(mail.subject).toBe("Notre mariage");
    expect(mail.html).toContain(`href="${link}"`);
    expect(mail.html).toContain("Open my invitation");
    expect(mail.html).toContain("This link is personal");
    expect(mail.text).toContain(`Open my invitation : ${link}`);
  });

  it("never lets the written text become HTML", () => {
    const mail = composeMail({
      ...base,
      kind: "announcement",
      locale: "fr",
      link: "https://lp27.fr/",
      body: 'Bonjour <script>alert(1)</script> "tous"',
    });
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &quot;tous&quot;");
    expect(mail.html).toContain(">Mariage de Léa &amp; Philippe</p>");
    expect(mail.text.startsWith("Mariage de Léa & Philippe\n\n")).toBe(true);
  });

  it("opens with the wedding of the couple, in the reader's language", () => {
    expect(weddingOf("Léa & Philippe", "fr")).toBe("Mariage de Léa & Philippe");
    // French elides before a vowel or a silent h.
    expect(weddingOf(" Élise et Hugo ", "fr")).toBe("Mariage d’Élise et Hugo");
    expect(weddingOf("Hélène et Marc", "fr")).toBe("Mariage d’Hélène et Marc");
    expect(weddingOf("Léa & Philippe", "en")).toBe("The wedding of Léa & Philippe");
    expect(weddingOf("Léa & Philippe", "ar")).toBe("عرس Léa & Philippe");
    expect(weddingOf("Léa & Philippe", "ar-Latn")).toBe("3ers Léa & Philippe");
    // No names in the settings: no heading at all, in the page or in the plain text.
    expect(weddingOf("  ", "fr")).toBe("");
    const bare = composeMail({
      ...base,
      coupleNames: "",
      kind: "announcement",
      locale: "fr",
      link: "https://lp27.fr/",
    });
    expect(bare.html).not.toContain("Mariage");
    expect(bare.text.startsWith("Bonjour")).toBe(true);
    const english = composeMail({
      ...base,
      kind: "announcement",
      locale: "en",
      link: "https://lp27.fr/",
    });
    expect(english.html).toContain(">The wedding of Léa &amp; Philippe</p>");
  });

  it("keeps paragraphs and line breaks, and writes right to left in Arabic", () => {
    const mail = composeMail({
      ...base,
      kind: "announcement",
      locale: "ar",
      link: "https://lp27.fr/",
    });
    expect(mail.html).toContain('dir="rtl"');
    expect(mail.html).toContain(
      "Bonjour &lt;Camille&gt; &amp; Alex,<br>voici votre invitation.</p>",
    );
    expect(mail.html.match(/<p style="margin:0 0 16px;line-height:1.6">/g)).toHaveLength(2);
  });

  it("opens the page a message is about, signed in when it carries a personal link", () => {
    const token = "b".repeat(64);
    // With a personal link: straight to the page, and the note asks not to forward it.
    const direct = composeMail({
      ...base,
      kind: "reminder",
      locale: "fr",
      personal: true,
      link: mailLink("replies", "https://lp27.fr", token),
      missing: "Il nous manque encore votre réponse.",
    });
    expect(direct.html).toContain(`href="https://lp27.fr/lien/${token}#replies"`);
    expect(direct.html).toContain(">Votre réponse</a>");
    expect(direct.html).toContain("Il nous manque encore votre réponse.");
    expect(direct.html).toContain("Ce lien est personnel");
    expect(direct.text).toContain(`Votre réponse : https://lp27.fr/lien/${token}#replies`);
    // Without one: the same page, behind the sign-in.
    const plain = composeMail({
      ...base,
      kind: "seating",
      locale: "en",
      link: mailLink("seating", "https://lp27.fr"),
    });
    expect(plain.html).toContain('href="https://lp27.fr/reponse#seating"');
    expect(plain.html).toContain(">Find my table</a>");
    expect(plain.html).toContain("Sign in with the e-mail address");
    // An announcement opens the page chosen for it, by name.
    const chosen = composeMail({
      ...base,
      kind: "announcement",
      page: "travel",
      locale: "fr",
      link: mailLink("travel", "https://lp27.fr"),
    });
    expect(chosen.html).toContain(">Venir et séjourner</a>");
    expect(mailLink("card", "https://lp27.fr")).toBe("https://lp27.fr/");
    expect(mailLink("card", "https://lp27.fr", token)).toBe(`https://lp27.fr/lien/${token}`);
  });

  it("keeps the page of an announcement with its kind, and lands a link on that page", () => {
    expect(writeSendKind("announcement", "travel")).toBe("announcement@travel");
    expect(writeSendKind("announcement", "card")).toBe("announcement");
    expect(writeSendKind("reminder", "travel")).toBe("reminder");
    expect(readSendKind("announcement@travel")).toEqual({ kind: "announcement", page: "travel" });
    expect(readSendKind("announcement")).toEqual({ kind: "announcement", page: "card" });
    // The other kinds have their own page, whatever is written after them.
    expect(readSendKind("reminder@photos")).toEqual({ kind: "reminder", page: "replies" });
    expect(readSendKind("seating")).toEqual({ kind: "seating", page: "seating" });
    expect(readSendKind("invitation")).toEqual({ kind: "invitation", page: "card" });
    expect(readSendKind("announcement@ailleurs")).toEqual({ kind: "announcement", page: "card" });
    // What follows "#" in a personal link, once its reader is signed in.
    expect(linkTarget("#replies")).toBe("/reponse#replies");
    expect(linkTarget("#seating")).toBe("/reponse#seating");
    expect(linkTarget("")).toBe("/invitation");
    expect(linkTarget("#card")).toBe("/invitation");
    expect(linkTarget("#//evil.example")).toBe("/invitation");
  });

  it("says in each language which replies are still awaited, by case", () => {
    const none = { self: false, answered: false, names: [], noContact: false, places: 0 };
    expect(awaitingLine("fr", { ...none, self: true })).toBe(
      "Il nous manque encore votre réponse.",
    );
    expect(
      awaitingLine("fr", { ...none, self: true, names: ["Alex", "Sam", "Noa"], noContact: true }),
    ).toBe(
      "Il nous manque encore votre réponse, ainsi que celle de Alex, Sam et Noa. Nous n’avons pas de coordonnées pour leur écrire directement.",
    );
    expect(awaitingLine("fr", { ...none, answered: true, names: ["Sam"], noContact: true })).toBe(
      "Nous avons bien reçu votre réponse, merci ! Il nous manque encore celle de Sam. Nous n’avons pas de coordonnées pour leur écrire directement.",
    );
    expect(awaitingLine("en", { ...none, names: ["Alex", "Sam"] })).toBe(
      "We are still missing the reply of Alex and Sam.",
    );
    expect(awaitingLine("fr", { ...none, self: true, places: 1 })).toBe(
      "Il nous manque encore votre réponse. Il reste aussi une place supplémentaire à confirmer.",
    );
    expect(awaitingLine("en", { ...none, places: 2 })).toBe(
      "There are also 2 additional places to confirm.",
    );
    for (const locale of ["ar", "ar-Latn"] as const)
      expect(awaitingLine(locale, { ...none, self: true, names: ["Sam"] })).toContain("Sam");
  });

  it("names the reader too, in every language, so that no reminder leaves a name out", () => {
    const none = { self: false, answered: false, names: [], noContact: false, places: 0 };
    const mine = { ...none, self: true, reader: "Camille Exemple" };
    expect(awaitingLine("fr", mine)).toBe("Camille Exemple, il nous manque encore votre réponse.");
    expect(awaitingLine("en", mine)).toBe("Camille Exemple, we are still missing your reply.");
    expect(awaitingLine("ar", mine)).toBe("Camille Exemple، بعدنا ناطرين جوابكن.");
    expect(awaitingLine("ar-Latn", mine)).toBe("Camille Exemple, ba3dna natrin jwebkon.");
    expect(awaitingLine("fr", { ...mine, names: ["Sam"], noContact: true })).toBe(
      "Camille Exemple, il nous manque encore votre réponse, ainsi que celle de Sam. Nous n’avons pas de coordonnées pour leur écrire directement.",
    );
    expect(
      awaitingLine("fr", { ...none, answered: true, reader: "Camille Exemple", names: ["Sam"] }),
    ).toBe(
      "Camille Exemple, nous avons bien reçu votre réponse, merci ! Il nous manque encore celle de Sam.",
    );
    // Every case of every language carries every name it is given.
    for (const locale of ["fr", "en", "ar", "ar-Latn"] as const)
      for (const one of [
        mine,
        { ...mine, names: ["Sam Exemple", "Noa Exemple"] },
        { ...none, answered: true, reader: "Camille Exemple", names: ["Sam Exemple"] },
        { ...none, names: ["Sam Exemple", "Noa Exemple"] },
      ])
        for (const name of [...one.names, ...("reader" in one ? [one.reader] : [])])
          expect(awaitingLine(locale, one)).toContain(name);
    // A name is written as it is, whatever it contains.
    expect(awaitingLine("fr", { ...mine, reader: "A $& {sentence} B" })).toBe(
      "A $& {sentence} B, il nous manque encore votre réponse.",
    );
  });

  it("keeps a reminder's case as one readable line, and reads it back", () => {
    const cases = [
      { self: true, answered: false, names: [], noContact: false, places: 0 },
      { self: true, answered: false, names: ["Alex", "Sam"], noContact: true, places: 2 },
      { self: false, answered: true, names: ["Sam"], noContact: true, places: 0 },
      { self: false, answered: false, names: [], noContact: false, places: 1 },
      {
        self: true,
        reader: "Camille Exemple",
        answered: false,
        names: [],
        noContact: false,
        places: 0,
      },
      {
        self: false,
        reader: "Camille Exemple",
        answered: true,
        names: ["Sam"],
        noContact: true,
        places: 1,
      },
    ];
    expect(cases.map(writeAwaiting)).toEqual([
      "Manque : sa réponse",
      "Manque : sa réponse, Alex, Sam, 2 place(s) supplémentaire(s) [sans coordonnées]",
      "Manque : Sam [a répondu] [sans coordonnées]",
      "Manque : 1 place(s) supplémentaire(s)",
      "Manque : sa réponse [écrit à Camille Exemple]",
      "Manque : Sam, 1 place(s) supplémentaire(s) [a répondu] [sans coordonnées] [écrit à Camille Exemple]",
    ]);
    for (const one of cases) expect(readAwaiting(writeAwaiting(one))).toEqual(one);
    // Found after another reason, and absent from a message that is no reminder.
    expect(readAwaiting("Accord absent · Manque : sa réponse")?.self).toBe(true);
    expect(readAwaiting("Simulation : aucun envoi réel")).toBeNull();
    expect(readAwaiting(null)).toBeNull();
    // A line written before reminders went to each person still reads as names.
    expect(readAwaiting("Manque : Camille (Dîner), Alex (Dîner)")).toMatchObject({
      self: false,
      names: ["Camille (Dîner)", "Alex (Dîner)"],
    });
  });

  it("accepts only the site's own secure address as the base of its links", () => {
    expect(siteOrigin("https://lp27.fr/admin?x=1")).toBe("https://lp27.fr");
    expect(siteOrigin("http://localhost:3000/admin")).toBe("http://localhost:3000");
    expect(siteOrigin("http://lp27.fr")).toBe("");
    expect(siteOrigin("javascript:alert(1)")).toBe("");
    expect(siteOrigin("lp27.fr")).toBe("");
  });

  it("builds the WhatsApp link that opens a chat with the text ready", () => {
    expect(whatsappLink("+33 6 12 34 56 78", "Bonjour & bienvenue\nÀ samedi")).toBe(
      "https://wa.me/33612345678?text=Bonjour%20%26%20bienvenue%0A%C3%80%20samedi",
    );
    expect(whatsappLink("", "Bonjour")).toBe("");
  });

  it("reads the sending settings, off unless explicitly switched on", () => {
    expect(readSettings({})).toMatchObject({
      senderEmail: "",
      senderVerified: false,
      sendingEnabled: false,
      accessEmailEnabled: false,
    });
    expect(
      readSettings({
        sender_email: "mariage@lp27.fr",
        sender_verified: true,
        sending_enabled: true,
        access_email_enabled: "yes",
      }),
    ).toMatchObject({
      senderEmail: "mariage@lp27.fr",
      senderVerified: true,
      sendingEnabled: true,
      accessEmailEnabled: false,
    });
  });
});

const group = { id: "g1", display_name: "Famille Exemple", preferred_language: "fr" };
const management = (settings: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  ({ groups: [group], sends: [], deliveries: [], settings, ...extra }) as unknown as ManagementData;
const ready = { sender_email: "mariage@lp27.fr", sender_verified: true, sending_enabled: true };

async function openPreview() {
  fireEvent.click(screen.getByRole("button", { name: "Sélectionner tous les groupes" }));
  fireEvent.change(screen.getByLabelText("Objet"), { target: { value: "Rappel" } });
  fireEvent.change(screen.getByLabelText("Message exact"), { target: { value: "Bonjour" } });
  fireEvent.click(screen.getByRole("button", { name: "Voir les destinataires et le message" }));
  return screen.findByRole("dialog");
}

describe("Sending a message for real", () => {
  const destinations = [
    { channel: "email", destination: "a@example.com", status: "queued", manual: false, reason: "" },
    { channel: "email", destination: "b@example.com", status: "queued", manual: false, reason: "" },
    {
      channel: "whatsapp",
      destination: "+33612345678",
      status: "skipped",
      manual: true,
      reason: "WhatsApp : envoi à la main",
    },
  ];

  it("sends after confirmation, a few e-mails at a time, and reports the count", async () => {
    calls.prepare.mockResolvedValue({
      destinations,
      subject: "Rappel",
      body: "Bonjour",
      sendingBlock: "",
    });
    calls.start.mockResolvedValue({ sendId: "send-1", queued: 2 });
    calls.carryOn
      .mockResolvedValueOnce({ sent: 1, failed: 0, slowed: false, remaining: 1 })
      .mockResolvedValueOnce({ sent: 1, failed: 0, slowed: false, remaining: 0 });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    page(<MessageManager data={management(ready)} />);
    expect(
      screen.getByText(/Envoi réel des e-mails activé, depuis mariage@lp27.fr/),
    ).toBeInTheDocument();
    const dialog = await openPreview();
    // WhatsApp is never sent by the site: a link opens the chat with the text ready.
    expect(within(dialog).getByRole("link", { name: "Ouvrir WhatsApp" })).toHaveAttribute(
      "href",
      expect.stringMatching(/^https:\/\/wa\.me\/33612345678\?text=Bonjour/),
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: /Envoyer réellement les e-mails \(\s*2\s*\)/ }),
    );
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("2 adresse(s) e-mail"));
    expect(await screen.findByText("2 message(s) envoyé(s).")).toBeInTheDocument();
    expect(calls.start).toHaveBeenCalledExactlyOnceWith({
      data: {
        groups: ["g1"],
        subject: "Rappel",
        body: "Bonjour",
        channels: ["email", "whatsapp"],
        kind: "announcement",
        page: "card",
      },
    });
    expect(calls.carryOn).toHaveBeenCalledTimes(2);
    expect(calls.carryOn).toHaveBeenLastCalledWith({
      data: { sendId: "send-1", origin: window.location.origin },
    });
  });

  it("sends nothing when the confirmation is refused", async () => {
    calls.prepare.mockResolvedValue({
      destinations,
      subject: "Rappel",
      body: "Bonjour",
      sendingBlock: "",
    });
    vi.spyOn(window, "confirm").mockReturnValue(false);
    page(<MessageManager data={management(ready)} />);
    const dialog = await openPreview();
    fireEvent.click(within(dialog).getByRole("button", { name: /Envoyer réellement/ }));
    expect(calls.start).not.toHaveBeenCalled();
  });

  it("keeps the real send out of reach, with the reason, until the settings allow it", async () => {
    calls.prepare.mockResolvedValue({
      destinations,
      subject: "Rappel",
      body: "Bonjour",
      sendingBlock: "Envoyez d’abord un e-mail de test réussi.",
    });
    calls.prepare.mockResolvedValueOnce({
      destinations,
      subject: "Rappel",
      body: "Bonjour",
      sendingBlock: "Envoyez d’abord un e-mail de test réussi.",
    });
    page(<MessageManager data={management({})} />);
    expect(screen.getByText(/Simulation uniquement/)).toBeInTheDocument();
    const dialog = await openPreview();
    expect(within(dialog).getByRole("button", { name: /Envoyer réellement/ })).toBeDisabled();
    expect(
      within(dialog).getByText(/Envoyez d’abord un e-mail de test réussi/),
    ).toBeInTheDocument();
    // A simulation is still possible.
    fireEvent.click(within(dialog).getByRole("button", { name: "Enregistrer comme simulation" }));
    await waitFor(() => expect(calls.prepare).toHaveBeenCalledTimes(2));
    expect(calls.prepare.mock.calls[1]?.[0].data.record).toBe(true);
  });

  it("stops and says so when an e-mail fails, and offers to try the failures again", async () => {
    calls.retry.mockResolvedValue({ queued: true });
    calls.carryOn.mockResolvedValue({ sent: 0, failed: 1, slowed: false, remaining: 0 });
    const history = management(ready, {
      sends: [
        {
          id: "send-1",
          subject: "Invitation",
          body: "Bonjour",
          created_at: "2026-12-03T10:00:00Z",
          dry_run: false,
        },
      ],
      deliveries: [
        {
          id: "d1",
          send_id: "send-1",
          channel: "email",
          destination: "a@example.com",
          status: "sent",
          reason: null,
        },
        {
          id: "d2",
          send_id: "send-1",
          channel: "email",
          destination: "b@example.com",
          status: "failed",
          reason: "Refusé",
        },
      ],
    });
    page(<MessageManager data={history} />);
    expect(screen.getByText(/Envoi réel : 1 envoyé\(s\), 1 en échec/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Réessayer les échecs \(1\)/ }));
    expect(await screen.findByText(/0 message\(s\) envoyé\(s\), 1 en échec/)).toBeInTheDocument();
    expect(calls.retry).toHaveBeenCalledExactlyOnceWith({ data: { sendId: "send-1" } });
  });

  it("sends WhatsApp too once it is automatic, and says what keeps the rest waiting", async () => {
    calls.prepare.mockResolvedValue({
      destinations: [
        destinations[0],
        { ...destinations[2], status: "queued", manual: false, reason: "" },
      ],
      subject: "Rappel",
      body: "Bonjour",
      sendingBlock: "",
      jobReady: true,
    });
    calls.start.mockResolvedValue({ sendId: "send-1", queued: 2 });
    calls.carryOn.mockResolvedValue({
      sent: 1,
      failed: 0,
      slowed: false,
      remaining: 0,
      blocked: "L’envoi WhatsApp automatique est désactivé.",
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    page(
      <MessageManager
        data={management({
          ...ready,
          whatsapp_template: "message_des_maries",
          whatsapp_verified: true,
          whatsapp_enabled: true,
        })}
      />,
    );
    expect(
      screen.getByText(/WhatsApp : envoi automatique avec le modèle message_des_maries/),
    ).toBeInTheDocument();
    const dialog = await openPreview();
    expect(within(dialog).getByText(/WhatsApp prêt à partir/)).toBeInTheDocument();
    expect(within(dialog).queryByRole("link", { name: "Ouvrir WhatsApp" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: /Envoyer réellement \(\s*2\s*\)/ }));
    expect(confirm).toHaveBeenCalledWith(
      expect.stringContaining("1 adresse(s) e-mail et 1 numéro(s) WhatsApp"),
    );
    expect(
      await screen.findByText(
        "1 message(s) envoyé(s). Le reste attend : L’envoi WhatsApp automatique est désactivé.",
      ),
    ).toBeInTheDocument();
  });

  it("programmes a message for later, with the exact instant and the site's address", async () => {
    calls.prepare.mockResolvedValue({
      destinations,
      subject: "Rappel",
      body: "Bonjour",
      sendingBlock: "",
      jobReady: false,
    });
    calls.schedule.mockResolvedValue({
      sendId: "send-2",
      at: "2027-03-01T08:00:00.000Z",
      jobReady: false,
    });
    page(<MessageManager data={management(ready)} />);
    const dialog = await openPreview();
    const button = within(dialog).getByRole("button", { name: "Programmer l’envoi" });
    expect(button).toBeDisabled();
    expect(
      within(dialog).getByText(/tâche planifiée du projet n’est pas encore en place/),
    ).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Ou programmer l’envoi pour le"), {
      target: { value: "2027-03-01T09:00" },
    });
    fireEvent.click(button);
    expect(
      await screen.findByText(/Message programmé pour le .*Attention : la tâche planifiée/),
    ).toBeInTheDocument();
    expect(calls.schedule).toHaveBeenCalledExactlyOnceWith({
      data: {
        groups: ["g1"],
        subject: "Rappel",
        body: "Bonjour",
        channels: ["email", "whatsapp"],
        kind: "announcement",
        page: "card",
        at: new Date("2027-03-01T09:00").toISOString(),
        origin: window.location.origin,
      },
    });
    // Nothing was sent now.
    expect(calls.start).not.toHaveBeenCalled();
  });

  it("shows a programmed message in the history and lets it be cancelled", async () => {
    calls.cancel.mockResolvedValue({ cancelled: true });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const history = management(ready, {
      sends: [
        {
          id: "send-2",
          subject: "Dernier rappel",
          body: "Bonjour",
          created_at: "2026-12-03T10:00:00Z",
          dry_run: false,
          scheduled_at: "2027-03-01T08:00:00Z",
          channels: ["email", "whatsapp"],
          group_ids: ["g1"],
        },
      ],
    });
    page(<MessageManager data={history} />);
    expect(screen.getByText(/Programmé pour le 1 mars 2027/)).toBeInTheDocument();
    expect(screen.getByText(/E-mail et WhatsApp · 1 groupe\(s\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(confirm).toHaveBeenCalled();
    expect(await screen.findByText("Message programmé annulé.")).toBeInTheDocument();
    expect(calls.cancel).toHaveBeenCalledExactlyOnceWith({ data: { sendId: "send-2" } });
  });

  it("counts what was received among what was sent", () => {
    const history = management(ready, {
      sends: [
        {
          id: "send-1",
          subject: "Nouvelles",
          body: "Bonjour",
          created_at: "2026-12-03T10:00:00Z",
          dry_run: false,
          scheduled_at: null,
          channels: ["email"],
          group_ids: ["g1"],
        },
      ],
      deliveries: [
        {
          id: "d1",
          send_id: "send-1",
          channel: "email",
          destination: "a@example.com",
          status: "delivered",
          reason: null,
        },
        {
          id: "d2",
          send_id: "send-1",
          channel: "email",
          destination: "b@example.com",
          status: "sent",
          reason: null,
        },
      ],
    });
    page(<MessageManager data={history} />);
    expect(screen.getByText(/Envoi réel : 2 envoyé\(s\), dont 1 reçu\(s\)/)).toBeInTheDocument();
    expect(screen.getByText(/a@example.com · Reçu/)).toBeInTheDocument();
  });
});

describe("Sending settings", () => {
  it("unlocks the switches only after a successful test e-mail", async () => {
    const act = vi.fn().mockResolvedValue(true);
    const refresh = vi.fn().mockResolvedValue(undefined);
    calls.test.mockResolvedValue({ to: "admin@example.com" });
    const { rerender } = render(
      <SendingSetup data={management({})} act={act} busy={false} refresh={refresh} />,
    );
    const real = () => screen.getByRole("checkbox", { name: /Autoriser l’envoi réel/ });
    expect(real()).toBeDisabled();
    expect(screen.getByRole("button", { name: "M’envoyer un e-mail de test" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Adresse d’expédition"), {
      target: { value: "Mariage@lp27.fr" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(act).toHaveBeenCalledExactlyOnceWith({
      kind: "settings",
      values: { senderEmail: "Mariage@lp27.fr", senderName: "" },
    });

    rerender(
      <SendingSetup
        data={management({ sender_email: "mariage@lp27.fr" })}
        act={act}
        busy={false}
        refresh={refresh}
      />,
    );
    expect(screen.getByText("Adresse pas encore testée")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "M’envoyer un e-mail de test" }));
    expect(await screen.findByText(/envoyé à admin@example.com/)).toBeInTheDocument();
    expect(calls.test).toHaveBeenCalledExactlyOnceWith({
      data: { origin: window.location.origin },
    });
    expect(refresh).toHaveBeenCalled();

    rerender(
      <SendingSetup
        data={management({ sender_email: "mariage@lp27.fr", sender_verified: true })}
        act={act}
        busy={false}
        refresh={refresh}
      />,
    );
    expect(screen.getByText("Adresse prouvée par un e-mail de test")).toBeInTheDocument();
    fireEvent.click(real());
    expect(act).toHaveBeenLastCalledWith({ kind: "settings", values: { sendingEnabled: true } });
  });

  it("shows why a test failed", async () => {
    calls.test.mockRejectedValue(
      new Error("Refusé par le service d’e-mail (403) : domain not verified"),
    );
    render(
      <SendingSetup
        data={management({ sender_email: "mariage@lp27.fr" })}
        act={vi.fn()}
        busy={false}
        refresh={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "M’envoyer un e-mail de test" }));
    expect(await screen.findByText(/domain not verified/)).toBeInTheDocument();
  });

  it("sets up automatic WhatsApp: template, test to one's own number, then the switch", async () => {
    const act = vi.fn().mockResolvedValue(true);
    const refresh = vi.fn().mockResolvedValue(undefined);
    calls.testWhatsApp.mockResolvedValue({ to: "+33612345678" });
    const connected = {
      sendingStatus: { whatsapp: true, mailTracking: false, whatsappTracking: false, job: false },
    };
    const { rerender } = render(
      <SendingSetup data={management({}, connected)} act={act} busy={false} refresh={refresh} />,
    );
    const auto = () =>
      screen.getByRole("checkbox", { name: /Envoyer les messages WhatsApp automatiquement/ });
    const testButton = () => screen.getByRole("button", { name: "M’envoyer un WhatsApp de test" });
    expect(auto()).toBeDisabled();
    expect(testButton()).toBeDisabled();
    expect(screen.getByText("Compte WhatsApp connecté au projet")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nom du modèle approuvé"), {
      target: { value: "message_des_maries" },
    });
    fireEvent.change(screen.getByLabelText("Anglais"), { target: { value: "en_US" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le modèle" }));
    expect(act).toHaveBeenCalledExactlyOnceWith({
      kind: "settings",
      values: {
        whatsappTemplate: "message_des_maries",
        whatsappLanguages: { fr: "fr", en: "en_US", ar: "ar", "ar-Latn": "" },
      },
    });

    const saved = {
      whatsapp_template: "message_des_maries",
      whatsapp_languages: { fr: "fr", en: "en_US", ar: "ar", "ar-Latn": "" },
    };
    rerender(
      <SendingSetup data={management(saved, connected)} act={act} busy={false} refresh={refresh} />,
    );
    expect(screen.getByText("Modèle pas encore testé")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Votre numéro WhatsApp, pour le test"), {
      target: { value: "+33 6 12 34 56 78" },
    });
    fireEvent.click(testButton());
    expect(
      await screen.findByText(/accepté par WhatsApp pour le \+33612345678/),
    ).toBeInTheDocument();
    expect(calls.testWhatsApp).toHaveBeenCalledExactlyOnceWith({
      data: { number: "+33 6 12 34 56 78", origin: window.location.origin },
    });

    rerender(
      <SendingSetup
        data={management({ ...saved, whatsapp_verified: true }, connected)}
        act={act}
        busy={false}
        refresh={refresh}
      />,
    );
    expect(screen.getByText("Modèle prouvé par un message de test")).toBeInTheDocument();
    fireEvent.click(auto());
    expect(act).toHaveBeenLastCalledWith({ kind: "settings", values: { whatsappEnabled: true } });
  });

  it("keeps the WhatsApp test out of reach until the account is connected, and lists the addresses to give", () => {
    render(
      <SendingSetup
        data={management({ whatsapp_template: "message_des_maries" })}
        act={vi.fn()}
        busy={false}
        refresh={vi.fn()}
      />,
    );
    expect(
      screen.getByText(/Compte WhatsApp Business pas encore relié au projet/),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Votre numéro WhatsApp, pour le test"), {
      target: { value: "+33612345678" },
    });
    expect(screen.getByRole("button", { name: "M’envoyer un WhatsApp de test" })).toBeDisabled();
    for (const address of [
      "/api/public/jobs/sends",
      "/api/public/hooks/resend",
      "/api/public/whatsapp/webhook",
    ])
      expect(screen.getByText(`${window.location.origin}${address}`)).toBeInTheDocument();
    expect(screen.getByText(/Tâche planifiée : pas encore en place/)).toBeInTheDocument();
  });
});
