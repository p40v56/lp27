import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import {
  awaitingLine,
  codeMailWords,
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
    const link = mailLink("card", "https://lp27.fr", `lien/${"a".repeat(64)}`);
    expect(link).toBe(`https://lp27.fr/lien/${"a".repeat(64)}`);
    // The short form: the group's name and four characters, then the page when it is not the card.
    expect(mailLink("card", "https://lp27.fr", "invite/famille-test/k7wm")).toBe(
      "https://lp27.fr/invite/famille-test/k7wm",
    );
    expect(mailLink("replies", "https://lp27.fr", "invite/famille-test/k7wm")).toBe(
      "https://lp27.fr/invite/famille-test/k7wm#replies",
    );
    const mail = composeMail({ ...base, kind: "invitation", locale: "en", link });
    expect(mail.subject).toBe("Notre mariage");
    expect(mail.html).toContain(`href="${link}"`);
    expect(mail.html).toContain("Open the invitation");
    expect(mail.html).toContain("Your link is personal. Please do not share it.");
    expect(mail.text).toContain(`Open the invitation : ${link}`);
  });

  it("never lets the written text become HTML", () => {
    const mail = composeMail({
      ...base,
      kind: "announcement",
      locale: "fr",
      link: "https://lp27.fr/",
      title: "Famille <b>Test</b>",
      image: 'https://lp27.fr/api/public/mail-image?v="x',
      body: 'Bonjour <script>alert(1)</script> "tous"',
    });
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).not.toContain("<b>");
    expect(mail.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &quot;tous&quot;");
    expect(mail.html).toContain(">Famille &lt;b&gt;Test&lt;/b&gt;</p>");
    expect(mail.html).toContain('src="https://lp27.fr/api/public/mail-image?v=&quot;x"');
  });

  it("is one card: the group's name written large, the text, the button, the couple's signature", () => {
    const mail = composeMail({
      ...base,
      kind: "invitation",
      locale: "fr",
      link: "https://lp27.fr/invite/famille-test/k7wm",
      title: "Famille Test",
      image: "https://lp27.fr/api/public/mail-image?v=12345678",
    });
    const order = [
      ">Invitation au mariage</p>",
      ">Famille Test</p>",
      "voici votre invitation.",
      ">Ouvrir l’invitation&nbsp;&nbsp;→</a>",
      ">À très bientôt,</p>",
      ">Léa &amp; Philippe</p>",
      "Votre lien est personnel. Merci de ne pas le partager.",
      '<img src="https://lp27.fr/api/public/mail-image?v=12345678"',
    ].map((piece) => mail.html.indexOf(piece));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // Two framed parts in one same row, so both frames take the whole height of the card;
    // they follow each other on a narrow screen.
    expect(mail.html.match(/class="lp-col/g)).toHaveLength(2);
    expect(mail.html).toMatch(
      /<\/td>(<td class="lp-gap"[^>]*>&nbsp;<\/td>){2}<td class="lp-col lp-art"/,
    );
    expect(mail.html).toContain(".lp-col{display:block!important");
    // As wide as the mock-up: 800 px, the picture filling its frame.
    expect(mail.html).toContain('width="800"');
    expect(mail.html).toContain("max-width:800px");
    expect(mail.html).toContain('width="378" style="display:block;width:100%;max-width:378px');
    // The picture is shown in an arch; a mailbox that does not round pictures shows it whole.
    expect(mail.html).toContain("border-radius:400px 400px 0 0");
    expect(mail.text).toBe(
      [
        "Invitation au mariage",
        "Famille Test",
        base.body,
        "Ouvrir l’invitation : https://lp27.fr/invite/famille-test/k7wm",
        "À très bientôt,\nLéa & Philippe",
        "Votre lien est personnel. Merci de ne pas le partager.",
      ].join("\n\n"),
    );
    // Nothing is written under the card, in the page or in the plain text, in any language.
    for (const locale of ["fr", "en", "ar"] as const) {
      const other = composeMail({ ...base, kind: "invitation", locale, link: "https://lp27.fr/" });
      expect(other.html.endsWith("</table></td></tr></table></body></html>")).toBe(true);
      for (const words of ["Vous recevez ce message", "You are receiving", "وصلتكن"]) {
        expect(other.html).not.toContain(words);
        expect(other.text).not.toContain(words);
      }
    }
  });

  it("stands as the text alone when the e-mails have no illustration", () => {
    const mail = composeMail({
      ...base,
      kind: "invitation",
      locale: "fr",
      link: "https://lp27.fr/",
      title: "Famille Test",
    });
    expect(mail.html).not.toContain("<img");
    expect(mail.html.match(/class="lp-col/g)).toHaveLength(1);
    expect(mail.html).toContain("max-width:440px");
  });

  it("writes a long name smaller, so that it keeps to two lines", () => {
    const size = (title: string) =>
      /class="lp-title" style="[^"]*font-size:(\d+)px/.exec(
        composeMail({ ...base, kind: "invitation", locale: "fr", link: "https://lp27.fr/", title })
          .html,
      )?.[1];
    expect(size("Famille Test")).toBe("44");
    expect(size("Famille Philippe Exemple")).toBe("36");
    expect(size("Famille de la Très Longue Lignée")).toBe("30");
  });

  it("writes a sign-in code large, without any button or link", () => {
    const words = codeMailWords("fr");
    const mail = composeMail({
      kind: "announcement",
      subject: words.subject,
      body: `${words.body}\n\n${words.expires}`,
      locale: "fr",
      code: "482913",
      coupleNames: "Léa & Philippe",
    });
    expect(mail.subject).toBe("Votre code d’accès");
    expect(mail.html).toContain(">482913</p>");
    expect(mail.html).not.toContain("<a ");
    expect(mail.html).not.toContain("Votre lien est personnel");
    // The code stands right under the sentence that announces it.
    expect(mail.html.indexOf(">482913</p>")).toBeGreaterThan(mail.html.indexOf(words.body));
    expect(mail.html.indexOf(">482913</p>")).toBeLessThan(mail.html.indexOf("Ce code expire"));
    expect(mail.text).toContain(`${words.body}\n\n482913\n\n${words.expires}`);
    for (const locale of ["en", "ar"] as const) {
      const other = codeMailWords(locale);
      expect(other.subject && other.body && other.expires).toBeTruthy();
    }
  });

  it("names the wedding of the couple when the reader's group is not known", () => {
    expect(weddingOf("Léa & Philippe", "fr")).toBe("Mariage de Léa & Philippe");
    // French elides before a vowel or a silent h.
    expect(weddingOf(" Élise et Hugo ", "fr")).toBe("Mariage d’Élise et Hugo");
    expect(weddingOf("Hélène et Marc", "fr")).toBe("Mariage d’Hélène et Marc");
    expect(weddingOf("Léa & Philippe", "en")).toBe("The wedding of Léa & Philippe");
    expect(weddingOf("Léa & Philippe", "ar")).toBe("عرس Léa & Philippe");
    expect(weddingOf("  ", "fr")).toBe("");
    // No names in the settings: no name written large and no signature, in the page or in the plain text.
    const bare = composeMail({
      ...base,
      coupleNames: "",
      kind: "announcement",
      locale: "fr",
      link: "https://lp27.fr/",
    });
    expect(bare.html).not.toContain("Mariage de");
    expect(bare.html).not.toContain('class="lp-title"');
    expect(bare.html).not.toContain("À très bientôt");
    expect(bare.text.startsWith("Invitation au mariage\n\nBonjour")).toBe(true);
    const english = composeMail({
      ...base,
      kind: "announcement",
      locale: "en",
      link: "https://lp27.fr/",
    });
    expect(english.html).toContain(">The wedding of Léa &amp; Philippe</p>");
    expect(english.html).toContain(">See you very soon,</p>");
  });

  it("keeps paragraphs and line breaks, and writes right to left in Arabic", () => {
    const mail = composeMail({
      ...base,
      kind: "announcement",
      locale: "ar",
      link: "https://lp27.fr/",
    });
    expect(mail.html.match(/dir="rtl"/g)).toHaveLength(2);
    expect(mail.html).toContain(
      "Bonjour &lt;Camille&gt; &amp; Alex,<br>voici votre invitation.</p>",
    );
    expect(
      mail.html.match(/<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#33302a">/g),
    ).toHaveLength(2);
    // The arrow of the button points the way the text is read.
    expect(mail.html).toContain("&nbsp;&nbsp;←</a>");
  });

  it("opens the page a message is about, signed in when it carries a personal link", () => {
    const token = "b".repeat(64);
    // With a personal link: straight to the page, and the note asks not to share it.
    const direct = composeMail({
      ...base,
      kind: "reminder",
      locale: "fr",
      personal: true,
      link: mailLink("replies", "https://lp27.fr", `lien/${token}`),
      missing: "Il nous manque encore votre réponse.",
    });
    expect(direct.html).toContain(`href="https://lp27.fr/lien/${token}#replies"`);
    expect(direct.html).toContain(">Votre réponse&nbsp;&nbsp;→</a>");
    expect(direct.html).toContain("Il nous manque encore votre réponse.");
    expect(direct.html).toContain("Votre lien est personnel");
    expect(direct.text).toContain(`Votre réponse : https://lp27.fr/lien/${token}#replies`);
    // Without one: the same page, behind the sign-in.
    const plain = composeMail({
      ...base,
      kind: "seating",
      locale: "en",
      link: mailLink("seating", "https://lp27.fr"),
    });
    expect(plain.html).toContain('href="https://lp27.fr/reponse#seating"');
    expect(plain.html).toContain(">Find my table&nbsp;&nbsp;→</a>");
    expect(plain.html).toContain("Sign in with the e-mail address");
    // An announcement opens the page chosen for it, by name.
    const chosen = composeMail({
      ...base,
      kind: "announcement",
      page: "travel",
      locale: "fr",
      link: mailLink("travel", "https://lp27.fr"),
    });
    expect(chosen.html).toContain(">Venir et séjourner&nbsp;&nbsp;→</a>");
    expect(mailLink("card", "https://lp27.fr")).toBe("https://lp27.fr/");
    expect(mailLink("card", "https://lp27.fr", `lien/${token}`)).toBe(
      `https://lp27.fr/lien/${token}`,
    );
  });

  it("keeps the page of a message with its kind, and lands a link on that page", () => {
    expect(writeSendKind("announcement", "travel")).toBe("announcement@travel");
    expect(writeSendKind("announcement", "card")).toBe("announcement");
    // Any kind can open any page; its own page is not written down.
    expect(writeSendKind("reminder", "travel")).toBe("reminder@travel");
    expect(writeSendKind("reminder", "replies")).toBe("reminder");
    expect(readSendKind("announcement@travel")).toEqual({ kind: "announcement", page: "travel" });
    expect(readSendKind("announcement")).toEqual({ kind: "announcement", page: "card" });
    expect(readSendKind("reminder@photos")).toEqual({ kind: "reminder", page: "photos" });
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
    for (const locale of ["ar"] as const)
      expect(awaitingLine(locale, { ...none, self: true, names: ["Sam"] })).toContain("Sam");
  });

  it("names the reader too, in every language, so that no reminder leaves a name out", () => {
    const none = { self: false, answered: false, names: [], noContact: false, places: 0 };
    const mine = { ...none, self: true, reader: "Camille Exemple" };
    expect(awaitingLine("fr", mine)).toBe("Camille Exemple, il nous manque encore votre réponse.");
    expect(awaitingLine("en", mine)).toBe("Camille Exemple, we are still missing your reply.");
    expect(awaitingLine("ar", mine)).toBe("Camille Exemple، بعدنا ناطرين جوابكن.");
    expect(awaitingLine("fr", { ...mine, names: ["Sam"], noContact: true })).toBe(
      "Camille Exemple, il nous manque encore votre réponse, ainsi que celle de Sam. Nous n’avons pas de coordonnées pour leur écrire directement.",
    );
    expect(
      awaitingLine("fr", { ...none, answered: true, reader: "Camille Exemple", names: ["Sam"] }),
    ).toBe(
      "Camille Exemple, nous avons bien reçu votre réponse, merci ! Il nous manque encore celle de Sam.",
    );
    // Every case of every language carries every name it is given.
    for (const locale of ["fr", "en", "ar"] as const)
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
    expect(cases.map((one) => writeAwaiting(one))).toEqual([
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
        whatsappLanguages: { fr: "fr", en: "en_US", ar: "ar" },
      },
    });

    const saved = {
      whatsapp_template: "message_des_maries",
      whatsapp_languages: { fr: "fr", en: "en_US", ar: "ar" },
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
