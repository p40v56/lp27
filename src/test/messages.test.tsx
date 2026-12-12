import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { MessageManager } from "@/components/admin-messages";
import { composeMail } from "@/lib/mail";
import { everyone, writeStoredMessage } from "@/lib/message-spec";
import { goalStarts } from "@/lib/message-templates";
import type { ManagementData } from "@/lib/wedding.functions";

const calls = vi.hoisted(() => ({
  prepare: vi.fn(),
  start: vi.fn(),
  carryOn: vi.fn(),
  retry: vi.fn(),
  schedule: vi.fn(),
  cancel: vi.fn(),
  tryOut: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wedding.functions", () => ({
  prepareMessage: calls.prepare,
  startSend: calls.start,
  continueSend: calls.carryOn,
  retrySend: calls.retry,
  scheduleSend: calls.schedule,
  cancelScheduledSend: calls.cancel,
  sendMessageTest: calls.tryOut,
}));
// A list of choices as a plain list: what is chosen is what the page receives.
vi.mock("@/components/wedding-fields", async (original) => ({
  ...(await original<typeof import("@/components/wedding-fields")>()),
  Choice: ({
    label,
    value,
    onChange,
    options,
  }: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    options: { value: string; label: string }[];
  }) => (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  ),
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

// Two groups. Camille signs in for the first, in French; Alex gave a number that agreed.
// Sam signs in for the second, in English; Noa gave an address. Camille and Alex have
// answered (Alex is not coming to the party); Sam has not; Noa only the dinner. The second
// group still has an additional place to confirm.
const ready = {
  sender_email: "mariage@site.example",
  sender_verified: true,
  sending_enabled: true,
  couple_names: "A & B",
};
const management = (
  settings: Record<string, unknown> = ready,
  extra: Record<string, unknown> = {},
) =>
  ({
    groups: [
      { id: "g1", display_name: "Famille Exemple", preferred_language: "fr" },
      { id: "g2", display_name: "Famille Smith", preferred_language: "en" },
    ],
    guests: [
      { id: "camille", name: "Camille Exemple", group_id: "g1", email: "", whatsapp: "" },
      { id: "alex", name: "Alex Exemple", group_id: "g1", email: "", whatsapp: "+33611111111" },
      { id: "sam", name: "Sam Smith", group_id: "g2", email: "", whatsapp: "" },
      { id: "noa", name: "Noa Smith", group_id: "g2", email: "noa@example.com", whatsapp: "" },
    ],
    recipients: [
      {
        id: "r1",
        group_id: "g1",
        name: "Camille Exemple",
        sign_in_email: "camille@example.com",
        recipient_slot: 1,
        preferred_language: "fr",
        revoked_at: null,
      },
      // An access that was withdrawn: nobody signs in with it any more.
      {
        id: "r0",
        group_id: "g2",
        name: "Noa Smith",
        sign_in_email: "ancienne@example.com",
        recipient_slot: 2,
        preferred_language: "ar",
        revoked_at: "2026-06-01T00:00:00Z",
      },
      {
        id: "r2",
        group_id: "g2",
        name: "Sam Smith",
        sign_in_email: "sam@example.com",
        recipient_slot: 1,
        preferred_language: "en",
        revoked_at: null,
      },
    ],
    events: [
      { id: "dinner", name: { fr: "Dîner" }, published: true },
      { id: "party", name: { fr: "Soirée" }, published: true },
      { id: "brunch", name: { fr: "Brunch" }, published: false },
    ],
    eligibility: ["camille", "alex", "sam", "noa"].flatMap((guest_id) => [
      { guest_id, event_id: "dinner" },
      { guest_id, event_id: "party" },
    ]),
    responses: [
      { guest_id: "camille", event_id: "dinner", attending: true },
      { guest_id: "camille", event_id: "party", attending: true },
      { guest_id: "alex", event_id: "dinner", attending: true },
      { guest_id: "alex", event_id: "party", attending: false },
      { guest_id: "noa", event_id: "dinner", attending: true },
    ],
    slots: [{ group_id: "g2", state: "unanswered", guest_id: null }],
    contacts: [
      {
        group_id: "g1",
        channel: "whatsapp",
        destination: "+33611111111",
        consent_at: "2026-01-01T00:00:00Z",
        opted_out: false,
      },
      {
        group_id: "g2",
        channel: "email",
        destination: "noa@example.com",
        consent_at: null,
        opted_out: false,
      },
    ],
    sends: [],
    deliveries: [],
    settings,
    ...extra,
  }) as unknown as ManagementData;

const choose = (name: string, value: string) =>
  fireEvent.change(screen.getByRole("combobox", { name }), { target: { value } });
const reach = () => screen.getByRole("status", { name: "Personnes concernées" });
const check = () => screen.getByRole("button", { name: "Voir les destinataires et le message" });
const write = (subject: string, body: string, language = "français") => {
  fireEvent.change(screen.getByLabelText(`Objet de l’e-mail, en ${language}`), {
    target: { value: subject },
  });
  fireEvent.change(screen.getByLabelText(`Texte, en ${language}`), { target: { value: body } });
};
const noReach = { people: 0, places: 0, direct: [], relayed: [], unreachable: [] };
const destinations = [
  {
    channel: "email",
    destination: "camille@example.com",
    status: "queued",
    manual: false,
    reason: "Pour : cette personne [écrit à Camille Exemple]",
    language: "fr",
    line: "",
    subject: "Nouvelles",
    body: "Bonjour",
  },
  {
    channel: "email",
    destination: "sam@example.com",
    status: "queued",
    manual: false,
    reason: "Pour : cette personne, Noa Smith [sans coordonnées] [écrit à Sam Smith]",
    language: "en",
    line: "This message is for you and for Noa Smith.",
    subject: "News",
    body: "Hello",
  },
  {
    channel: "whatsapp",
    destination: "+33611111111",
    status: "skipped",
    manual: true,
    reason: "WhatsApp : envoi à la main · Pour : cette personne [écrit à Alex Exemple]",
    language: "fr",
    line: "",
    subject: "Nouvelles",
    body: "Bonjour",
  },
];
const prepared = (extra: Record<string, unknown> = {}) => ({
  destinations,
  reach: {
    people: 4,
    places: 0,
    direct: ["Camille Exemple", "Sam Smith", "Alex Exemple"],
    relayed: ["Noa Smith"],
    unreachable: [],
  },
  dryRun: true,
  sendingBlock: "",
  jobReady: true,
  ...extra,
});
const news = {
  audience: everyone,
  texts: { fr: { subject: "Nouvelles", body: "Bonjour" } },
  channels: ["email", "whatsapp"],
  page: "itinerary",
};
async function openPreview() {
  write("Nouvelles", "Bonjour");
  fireEvent.click(check());
  return screen.findByRole("dialog");
}

describe("Composing a message: what it is for", () => {
  it("starts on a piece of news for everyone, and says what is still missing before it can be checked", () => {
    page(<MessageManager data={management()} />);
    expect(screen.getByRole("radio", { name: /^Informer/ })).toBeChecked();
    expect(screen.getByRole("combobox", { name: "Destinataires" })).toHaveValue("all");
    expect(screen.getByRole("combobox", { name: "Réponse" })).toHaveValue("any");
    expect(screen.getByRole("combobox", { name: "Le bouton du message ouvre" })).toHaveValue(
      "itinerary",
    );
    expect(check()).toBeDisabled();
    expect(screen.getByText("Écrivez le texte dans au moins une langue.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Texte, en français"), { target: { value: "Bonjour" } });
    expect(screen.getByText("Indiquez l’objet de l’e-mail.")).toBeInTheDocument();
    // WhatsApp alone needs no subject.
    fireEvent.click(screen.getByRole("checkbox", { name: "E-mail" }));
    expect(check()).toBeEnabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "WhatsApp" }));
    expect(screen.getByText("Cochez au moins un canal.")).toBeInTheDocument();
    expect(check()).toBeDisabled();
    // Not even by the keyboard.
    const form = check().closest("form");
    if (form) fireEvent.submit(form);
    expect(calls.prepare).not.toHaveBeenCalled();
  });

  it("proposes who, which page and a first text for each goal, and keeps a text changed by hand", () => {
    page(<MessageManager data={management()} />);
    fireEvent.click(screen.getByRole("radio", { name: /^Relancer les réponses/ }));
    expect(screen.getByRole("combobox", { name: "Réponse" })).toHaveValue("missing");
    expect(screen.getByRole("combobox", { name: "Le bouton du message ouvre" })).toHaveValue(
      "replies",
    );
    expect(screen.getByLabelText("Objet de l’e-mail, en français")).toHaveValue(
      goalStarts.remind.texts.fr?.subject,
    );
    expect(check()).toBeEnabled();
    // Untouched, the proposed text follows the goal.
    fireEvent.click(screen.getByRole("radio", { name: /^Inviter/ }));
    expect(screen.getByLabelText("Texte, en français")).toHaveValue(
      goalStarts.invite.texts.fr?.body,
    );
    expect(screen.getByRole("combobox", { name: "Réponse" })).toHaveValue("any");
    // Changed by hand, it stays; the people and the page still follow.
    fireEvent.change(screen.getByLabelText("Texte, en français"), {
      target: { value: "Notre texte à nous" },
    });
    fireEvent.click(screen.getByRole("radio", { name: /^Remercier/ }));
    expect(screen.getByLabelText("Texte, en français")).toHaveValue("Notre texte à nous");
    expect(screen.getByRole("combobox", { name: "Réponse" })).toHaveValue("coming");
    expect(screen.getByRole("combobox", { name: "Le bouton du message ouvre" })).toHaveValue(
      "card",
    );
    expect(screen.getByRole("radio", { name: /^Remercier/ })).toBeChecked();
  });
});

describe("Composing a message: who receives it", () => {
  it("counts the people as the audience is narrowed, and how each is reached", () => {
    page(<MessageManager data={management()} />);
    expect(reach()).toHaveTextContent(
      "4 personne(s) concernée(s) : 4 écrite(s) directement, 0 via le chef de famille de leur groupe, 0 injoignable(s).",
    );
    expect(reach()).toHaveTextContent("4 adresse(s) ou numéro(s) recevront le message");
    // Reply missing: Sam and Noa, and the place their group still has to confirm.
    choose("Réponse", "missing");
    expect(reach()).toHaveTextContent("2 personne(s) concernée(s) : 2 écrite(s) directement");
    expect(reach()).toHaveTextContent("1 place(s) supplémentaire(s) à confirmer");
    choose("Réponse", "notComing");
    expect(reach()).toHaveTextContent("0 personne(s) concernée(s)");
    // One moment: only the published ones are offered.
    choose("Réponse", "any");
    expect(
      within(screen.getByRole("combobox", { name: "Moment" }))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Tous les moments", "Dîner", "Soirée"]);
    expect(screen.queryByRole("combobox", { name: "Pour ce moment" })).toBeNull();
    choose("Moment", "party");
    expect(reach()).toHaveTextContent("1 personne(s) concernée(s)");
    choose("Pour ce moment", "invited");
    expect(reach()).toHaveTextContent("4 personne(s) concernée(s)");
    choose("Moment", "all");
    choose("Langue du groupe", "en");
    expect(reach()).toHaveTextContent("2 personne(s) concernée(s)");
  });

  it("lets groups or people be picked one by one, and names who is reached how", () => {
    page(<MessageManager data={management()} />);
    choose("Destinataires", "groups");
    expect(reach()).toHaveTextContent("0 personne(s) concernée(s)");
    expect(screen.getByText("Cochez au moins un groupe.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Rechercher un groupe"), { target: { value: "smi" } });
    expect(screen.queryByRole("checkbox", { name: "Famille Exemple" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Famille Smith" }));
    expect(reach()).toHaveTextContent("2 personne(s) concernée(s)");

    choose("Destinataires", "guests");
    expect(screen.getByText("Cochez au moins une personne.")).toBeInTheDocument();
    // A person is found by their name or by their group's.
    fireEvent.change(screen.getByLabelText("Rechercher une personne"), {
      target: { value: "exemple" },
    });
    expect(
      within(screen.getByRole("list", { name: "Personnes" }))
        .getAllByRole("checkbox")
        .map((box) => box.getAttribute("aria-label") ?? box.closest("label")?.textContent),
    ).toEqual(["Camille ExempleFamille Exemple", "Alex ExempleFamille Exemple"]);
    fireEvent.click(screen.getByRole("checkbox", { name: /Alex Exemple/ }));
    fireEvent.change(screen.getByLabelText("Rechercher une personne"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Noa Smith/ }));
    expect(reach()).toHaveTextContent("2 personne(s) concernée(s) : 2 écrite(s) directement");
    // Without WhatsApp, Alex has no way of his own: Camille, who signs in for the group, is told.
    fireEvent.click(screen.getByRole("checkbox", { name: "WhatsApp" }));
    expect(reach()).toHaveTextContent(
      "1 écrite(s) directement, 1 via le chef de famille de leur groupe, 0 injoignable(s)",
    );
    expect(reach()).toHaveTextContent("Écrites directement : Noa Smith");
    expect(reach()).toHaveTextContent("Via le chef de famille de leur groupe : Alex Exemple");
    // Without e-mail either way round: nobody signs in by WhatsApp, so Noa is out of reach.
    fireEvent.click(screen.getByRole("checkbox", { name: "WhatsApp" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "E-mail" }));
    expect(reach()).toHaveTextContent("1 écrite(s) directement, 0 via");
    expect(reach()).toHaveTextContent("Injoignables : Noa Smith");
  });

  it("starts from the people another page already picked", () => {
    page(
      <MessageManager
        data={management()}
        preset={{ goal: "remind", audience: { scope: "groups", groups: ["g2"] } }}
      />,
    );
    expect(screen.getByRole("radio", { name: /^Relancer les réponses/ })).toBeChecked();
    expect(screen.getByRole("combobox", { name: "Destinataires" })).toHaveValue("groups");
    expect(screen.getByRole("checkbox", { name: "Famille Smith" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Famille Exemple" })).not.toBeChecked();
    expect(screen.getByRole("combobox", { name: "Réponse" })).toHaveValue("missing");
    expect(reach()).toHaveTextContent("2 personne(s) concernée(s)");
    // Inside another page's window: no title of its own, no history.
    expect(screen.queryByRole("heading", { name: "Messages" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Historique" })).toBeNull();
  });
});

describe("Composing a message: its words", () => {
  it("has one text per language that someone reads, and sends them all with the audience and the page", async () => {
    calls.prepare.mockResolvedValue(prepared({ destinations: [], reach: noReach }));
    page(<MessageManager data={management()} />);
    // French is the site's language, English is read by the second group; nobody reads Arabic.
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Français2",
      "Anglais2",
    ]);
    write("Nouvelles", "Bonjour");
    fireEvent.click(screen.getByRole("tab", { name: /Anglais/ }));
    // Nothing in English yet: its readers would get the French text.
    expect(
      screen.getByText(
        /Rien n’est écrit dans cette langue : ils recevront le texte ci-contre, en français/,
      ),
    ).toBeInTheDocument();
    write("News", "Hello", "anglais");
    expect(screen.queryByText(/Rien n’est écrit dans cette langue/)).toBeNull();
    choose("Le bouton du message ouvre", "dresscode");
    choose("Réponse", "coming");
    fireEvent.click(check());
    await waitFor(() => expect(calls.prepare).toHaveBeenCalledTimes(1));
    expect(calls.prepare.mock.calls[0]?.[0]).toEqual({
      data: {
        audience: { ...everyone, reply: "coming" },
        texts: {
          fr: { subject: "Nouvelles", body: "Bonjour" },
          en: { subject: "News", body: "Hello" },
        },
        channels: ["email", "whatsapp"],
        page: "dresscode",
        record: false,
      },
    });
  });

  it("shows the e-mail as it will arrive, with what the site adds marked as such", () => {
    page(<MessageManager data={management()} />);
    const preview = () => within(screen.getByRole("group", { name: "Aperçu de l’e-mail" }));
    expect(preview().getByText("Votre texte apparaîtra ici.")).toBeInTheDocument();
    write("Nouvelles", "Bonjour,\n\nle programme est en ligne.");
    choose("Le bouton du message ouvre", "travel");
    expect(preview().getByText("Nouvelles")).toBeInTheDocument();
    // Above the text: the small line, then the name of the reader's group written large.
    expect(preview().getByText("Invitation au mariage")).toBeInTheDocument();
    expect(preview().getByText("Famille Exemple")).toBeInTheDocument();
    expect(
      preview().getByText("ajouté par le site : le nom du groupe de chaque destinataire"),
    ).toBeInTheDocument();
    expect(preview().getByText("le programme est en ligne.")).toBeInTheDocument();
    expect(preview().getByText("Venir et séjourner")).toBeInTheDocument();
    // Under the button: the couple's signature, then the note about the link.
    expect(preview().getByText("À très bientôt,")).toBeInTheDocument();
    expect(preview().getByText(/Votre lien est personnel/)).toBeInTheDocument();
    // News for everyone, each written to directly: no sentence is added.
    expect(preview().getAllByText("ajouté par le site")).toHaveLength(1);
    // The e-mail exactly as it leaves is shown too, in a frame that runs nothing.
    const frame = preview().getByTitle("E-mail tel qu’il sera reçu");
    expect(frame).toHaveAttribute("sandbox", "");
    const document = frame.getAttribute("srcdoc") ?? "";
    expect(document).toContain(">Famille Exemple</p>");
    expect(document).toContain("le programme est en ligne.</p>");
    expect(document).toContain(">Venir et séjourner&nbsp;&nbsp;→</a>");
    expect(document).toContain('href="#"');
    expect(preview().queryByText(/selon ce qui manque/)).toBeNull();
    // A reminder says what is missing; the example is a real reader of the language shown.
    choose("Réponse", "missing");
    fireEvent.click(screen.getByRole("tab", { name: /Anglais/ }));
    expect(
      preview().getByText(
        "Sam Smith, we are still missing your reply. There is also one additional place to confirm.",
      ),
    ).toBeInTheDocument();
    expect(
      preview().getByText("ajouté par le site, selon ce qui manque à chacun"),
    ).toBeInTheDocument();
    // English is not written: the preview shows what its readers get, the French text.
    expect(preview().getByText("le programme est en ligne.")).toBeInTheDocument();
    expect(preview().getByText("Travel and stay")).toBeInTheDocument();
    // News that one person receives for another says so.
    choose("Réponse", "any");
    fireEvent.click(screen.getByRole("checkbox", { name: "WhatsApp" }));
    fireEvent.click(screen.getByRole("tab", { name: /Français/ }));
    expect(
      preview().getByText(/Ce message s’adresse à vous ainsi qu’à Alex Exemple\./),
    ).toBeInTheDocument();
    expect(
      preview().getByText("ajouté par le site, pour qui reçoit au nom d’autres personnes"),
    ).toBeInTheDocument();
  });

  it("sends the text of the language shown to the administrator alone, as a test", async () => {
    calls.tryOut.mockResolvedValue({ to: "admin@example.com" });
    page(<MessageManager data={management()} />);
    const button = () => screen.getByRole("button", { name: /M’envoyer un test en français/ });
    expect(button()).toBeDisabled();
    write("Nouvelles", "Bonjour");
    fireEvent.click(button());
    expect(
      await screen.findByText(
        "Test envoyé à admin@example.com, en français. Rien n’est parti aux invités.",
      ),
    ).toBeInTheDocument();
    expect(calls.tryOut).toHaveBeenCalledExactlyOnceWith({
      data: {
        texts: { fr: { subject: "Nouvelles", body: "Bonjour" } },
        page: "itinerary",
        locale: "fr",
        origin: window.location.origin,
      },
    });
    expect(calls.prepare).not.toHaveBeenCalled();
    calls.tryOut.mockRejectedValue(new Error("Enregistrez d’abord l’adresse d’expédition."));
    fireEvent.click(button());
    expect(
      await screen.findByText("Enregistrez d’abord l’adresse d’expédition."),
    ).toBeInTheDocument();
  });

  it("opens the card by its name when the link signs in, in a real e-mail too", () => {
    const mail = (personal: boolean) =>
      composeMail({
        kind: "announcement",
        page: "card",
        personal,
        subject: "Nouvelles",
        body: "Bonjour",
        locale: "fr",
        link: "https://site.example/",
      }).html;
    expect(mail(true)).toContain(">Ouvrir l’invitation&nbsp;&nbsp;→</a>");
    expect(mail(false)).toContain(">Ouvrir l’espace invités&nbsp;&nbsp;→</a>");
  });
});

describe("Sending a message for real", () => {
  it("shows who receives what, then sends after confirmation, a few at a time", async () => {
    calls.prepare.mockResolvedValue(prepared());
    calls.start.mockResolvedValue({ sendId: "send-1", queued: 2 });
    calls.carryOn
      .mockResolvedValueOnce({ sent: 1, failed: 0, slowed: false, remaining: 1 })
      .mockResolvedValueOnce({ sent: 1, failed: 0, slowed: false, remaining: 0 });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    page(<MessageManager data={management()} />);
    expect(
      screen.getByText(/Envoi réel des e-mails activé, depuis mariage@site.example/),
    ).toBeInTheDocument();
    const dialog = within(await openPreview());
    expect(
      dialog.getByText(
        /4 personne\(s\) concernée\(s\) : 3\s+écrite\(s\) directement, 1 via le chef de famille de leur\s+groupe, 0 injoignable\(s\)\. Le bouton ouvre :\s+Le programme\./,
      ),
    ).toBeInTheDocument();
    // The text each language receives, and for each destination what the site adds.
    expect(dialog.getByText(/Texte reçu en français \(\s*2\s*\)/)).toBeInTheDocument();
    expect(dialog.getByText(/Texte reçu en anglais \(\s*1\s*\)/)).toBeInTheDocument();
    expect(dialog.getByText("Hello")).toBeInTheDocument();
    expect(dialog.getByText("This message is for you and for Noa Smith.")).toBeInTheDocument();
    expect(dialog.getByText(/sam@example\.com · anglais/)).toBeInTheDocument();
    // WhatsApp by hand: a link opens the chat with the reader's text and the way to the page.
    expect(dialog.getByRole("link", { name: "Ouvrir WhatsApp" })).toHaveAttribute(
      "href",
      `https://wa.me/33611111111?text=${encodeURIComponent(`Bonjour\n\n${window.location.origin}/reponse#itinerary`)}`,
    );
    fireEvent.click(
      dialog.getByRole("button", { name: /Envoyer réellement les e-mails \(\s*2\s*\)/ }),
    );
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("2 adresse(s) e-mail"));
    expect(await screen.findByText("2 message(s) envoyé(s).")).toBeInTheDocument();
    expect(calls.start).toHaveBeenCalledExactlyOnceWith({ data: news });
    expect(calls.carryOn).toHaveBeenCalledTimes(2);
    expect(calls.carryOn).toHaveBeenLastCalledWith({
      data: { sendId: "send-1", origin: window.location.origin },
    });
  });

  it("sends nothing when the confirmation is refused", async () => {
    calls.prepare.mockResolvedValue(prepared());
    vi.spyOn(window, "confirm").mockReturnValue(false);
    page(<MessageManager data={management()} />);
    const dialog = await openPreview();
    fireEvent.click(within(dialog).getByRole("button", { name: /Envoyer réellement/ }));
    expect(calls.start).not.toHaveBeenCalled();
  });

  it("keeps the real send out of reach, with the reason, until the settings allow it", async () => {
    calls.prepare.mockResolvedValue(
      prepared({
        sendingBlock: "Envoyez d’abord un e-mail de test réussi.",
        reach: { ...noReach, people: 1, unreachable: ["Zoé Petit"] },
      }),
    );
    page(<MessageManager data={management({})} />);
    expect(screen.getByText(/Simulation uniquement/)).toBeInTheDocument();
    const dialog = within(await openPreview());
    expect(dialog.getByRole("button", { name: /Envoyer réellement/ })).toBeDisabled();
    expect(dialog.getByText(/Envoyez d’abord un e-mail de test réussi/)).toBeInTheDocument();
    expect(dialog.getByText("Injoignables : Zoé Petit.")).toBeInTheDocument();
    // A simulation is still possible.
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer comme simulation" }));
    await waitFor(() => expect(calls.prepare).toHaveBeenCalledTimes(2));
    expect(calls.prepare.mock.calls[1]?.[0].data).toEqual({ ...news, record: true });
    expect(
      await screen.findByText("Simulation enregistrée. Aucun message n’a quitté le site."),
    ).toBeInTheDocument();
  });

  it("sends WhatsApp too once it is automatic, and says what keeps the rest waiting", async () => {
    calls.prepare.mockResolvedValue(
      prepared({
        destinations: [
          destinations[0],
          { ...destinations[2], status: "queued", manual: false, reason: "" },
        ],
      }),
    );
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
    expect(screen.getByText(/au-delà de 700 caractères il est coupé/)).toBeInTheDocument();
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
});

describe("Programming a message", () => {
  it("keeps a message for later, with the exact instant and the site's address", async () => {
    calls.prepare.mockResolvedValue(prepared({ jobReady: false }));
    calls.schedule.mockResolvedValue({ sendId: "send-2", jobReady: false });
    page(<MessageManager data={management()} />);
    const dialog = within(await openPreview());
    const button = dialog.getByRole("button", { name: "Programmer l’envoi" });
    expect(button).toBeDisabled();
    expect(
      dialog.getByText(/tâche planifiée du projet n’est pas encore en place/),
    ).toBeInTheDocument();
    // News is not a reminder: no series is offered.
    expect(dialog.queryByRole("group", { name: "Relances automatiques" })).toBeNull();
    fireEvent.change(dialog.getByLabelText("Ou programmer l’envoi pour le"), {
      target: { value: "2027-03-01T09:00" },
    });
    fireEvent.click(button);
    expect(
      await screen.findByText(/Message programmé pour le .*Attention : la tâche planifiée/),
    ).toBeInTheDocument();
    expect(calls.schedule).toHaveBeenCalledExactlyOnceWith({
      data: {
        ...news,
        at: new Date("2027-03-01T09:00").toISOString(),
        origin: window.location.origin,
      },
    });
    expect(calls.start).not.toHaveBeenCalled();
  });

  it("programmes a reminder several times before the reply deadline, future dates only", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2027, 2, 10, 12, 0) });
    try {
      calls.prepare.mockResolvedValue(prepared());
      calls.schedule.mockResolvedValue({ sendId: "send-x", jobReady: true });
      page(<MessageManager data={management({ ...ready, rsvp_deadline: "2027-04-01" })} />);
      fireEvent.click(screen.getByRole("radio", { name: /^Relancer les réponses/ }));
      fireEvent.click(check());
      const series = within(
        within(await screen.findByRole("dialog")).getByRole("group", {
          name: "Relances automatiques",
        }),
      );
      expect(series.getByText(/date limite de réponse \(\s*1 avril 2027\s*\)/)).toBeInTheDocument();
      // 30 days before is already past: two dates remain.
      expect(series.getByLabelText("Jours avant la date limite")).toHaveValue("30, 14, 7");
      expect(
        series.getByText(/1 date\(s\) déjà passée\(s\) laissée\(s\) de côté/),
      ).toBeInTheDocument();
      fireEvent.change(series.getByLabelText("Heure d’envoi"), { target: { value: "09:30" } });
      fireEvent.click(series.getByRole("button", { name: /Programmer 2 relance\(s\)/ }));
      expect(await screen.findByText(/^2 relance\(s\) programmée\(s\) : /)).toBeInTheDocument();
      expect(calls.schedule).toHaveBeenCalledTimes(2);
      const reminder = {
        audience: { ...everyone, reply: "missing" },
        texts: goalStarts.remind.texts,
        channels: ["email", "whatsapp"],
        page: "replies",
        origin: window.location.origin,
      };
      expect(calls.schedule.mock.calls.map((call) => call[0])).toEqual([
        { data: { ...reminder, at: new Date(2027, 2, 18, 9, 30).toISOString() } },
        { data: { ...reminder, at: new Date(2027, 2, 25, 9, 30).toISOString() } },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks for the reply deadline before offering a series", async () => {
    calls.prepare.mockResolvedValue(prepared());
    page(<MessageManager data={management()} />);
    fireEvent.click(screen.getByRole("radio", { name: /^Relancer les réponses/ }));
    fireEvent.click(check());
    const series = within(
      within(await screen.findByRole("dialog")).getByRole("group", {
        name: "Relances automatiques",
      }),
    );
    expect(
      series.getByText(/Indiquez la date limite de réponse dans les réglages/),
    ).toBeInTheDocument();
    expect(series.queryByRole("button")).toBeNull();
  });
});

describe("The history of messages", () => {
  const send = (extra: Record<string, unknown>) => ({
    id: "send-1",
    subject: "Nouvelles",
    body: "Bonjour",
    kind: "announcement",
    created_at: "2026-12-03T10:00:00Z",
    dry_run: false,
    scheduled_at: null,
    channels: ["email", "whatsapp"],
    group_ids: ["g1"],
    ...extra,
  });

  it("says for whom a message was written, in which languages and which page it opens", () => {
    const stored = send({
      subject: "Dress code",
      kind: "reminder@dresscode",
      body: writeStoredMessage(
        {
          fr: { subject: "Dress code", body: "Bonjour" },
          en: { subject: "Dress code is out", body: "Hello" },
        },
        { ...everyone, reply: "missing", event: "party", eventMode: "invited" },
      ),
    });
    const history = management(ready, {
      sends: [stored, send({ id: "send-0", subject: "Avant" })],
      deliveries: [
        {
          id: "d1",
          send_id: "send-1",
          channel: "whatsapp",
          destination: "+33611111111",
          status: "skipped",
          reason: "WhatsApp : envoi à la main · Manque : sa réponse [écrit à Alex Exemple]",
        },
        {
          id: "d2",
          send_id: "send-1",
          channel: "email",
          destination: "sam@example.com",
          status: "delivered",
          reason: null,
        },
      ],
    });
    page(<MessageManager data={history} />);
    const panel = within(screen.getByRole("region", { name: "Historique" }));
    expect(panel.getByText("Dress code")).toBeInTheDocument();
    // The kept body is never shown as it is.
    expect(panel.queryByText(/"v":2/)).toBeNull();
    expect(
      panel.getByText(
        /Tous les invités · réponse manquante · invités à : Soirée\s+· le bouton ouvre : Dress code\s+· écrit en français, anglais/,
      ),
    ).toBeInTheDocument();
    // A message from before audiences: its groups, and the page of its kind.
    expect(
      panel.getByText(/1 groupe\(s\)\s+· le bouton ouvre : Le faire-part/),
    ).toBeInTheDocument();
    expect(panel.getByText(/Envoi réel : 1 envoyé\(s\), dont 1 reçu\(s\)/)).toBeInTheDocument();
    // By hand, the administrator sends what the site would have: the reader's text, the
    // sentence written for them, then the way to the page.
    expect(panel.getByRole("link", { name: "Ouvrir WhatsApp" })).toHaveAttribute(
      "href",
      `https://wa.me/33611111111?text=${encodeURIComponent(
        `Bonjour\n\nAlex Exemple, il nous manque encore votre réponse.\n\n${window.location.origin}/reponse#dresscode`,
      )}`,
    );
  });

  it("lets a programmed message be cancelled", async () => {
    calls.cancel.mockResolvedValue({ cancelled: true });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const history = management(ready, {
      sends: [
        send({ id: "send-2", subject: "Dernier rappel", scheduled_at: "2027-03-01T08:00:00Z" }),
      ],
    });
    page(<MessageManager data={history} />);
    expect(screen.getByText(/Programmé pour le 1 mars 2027/)).toBeInTheDocument();
    expect(
      screen.getByText(/E-mail et WhatsApp · destinataires\s+établis au moment de l’envoi/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(confirm).toHaveBeenCalled();
    expect(await screen.findByText("Message programmé annulé.")).toBeInTheDocument();
    expect(calls.cancel).toHaveBeenCalledExactlyOnceWith({ data: { sendId: "send-2" } });
  });

  it("says so when an e-mail fails, and offers to try the failures again", async () => {
    calls.retry.mockResolvedValue({ queued: true });
    calls.carryOn.mockResolvedValue({ sent: 0, failed: 1, slowed: false, remaining: 0 });
    const history = management(ready, {
      sends: [send({})],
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
    expect(screen.getByText(/b@example.com · Échec · Refusé/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Réessayer les échecs \(1\)/ }));
    expect(await screen.findByText(/0 message\(s\) envoyé\(s\), 1 en échec/)).toBeInTheDocument();
    expect(calls.retry).toHaveBeenCalledExactlyOnceWith({ data: { sendId: "send-1" } });
  });
});
