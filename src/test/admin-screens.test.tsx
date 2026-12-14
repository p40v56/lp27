import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { SettingsManager } from "@/components/admin-settings";
import { ReplyDashboard, dishLines } from "@/components/admin-replies";
import type { ManagementData } from "@/lib/wedding.functions";

const calls = vi.hoisted(() => ({ prepare: vi.fn(), spotify: vi.fn(), mailImage: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/spotify.functions", () => ({ checkSpotify: calls.spotify }));
vi.mock("@/lib/admin.functions", () => ({ saveAdminPhone: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {} } }));
vi.mock("@/lib/wedding.functions", () => ({
  schedulerStatus: async () => ({ key: false, seenAt: null }),
  saveSiteDescription: vi.fn(),
  savePublicPicture: calls.mailImage,
  sendTestCode: vi.fn(),
  prepareMessage: calls.prepare,
  startSend: vi.fn(),
  continueSend: vi.fn(),
  retrySend: vi.fn(),
  scheduleSend: vi.fn(),
  cancelScheduledSend: vi.fn(),
  sendMessageTest: vi.fn(),
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  calls.prepare.mockReset();
  calls.spotify.mockReset();
  calls.mailImage.mockReset();
});

const page = (ui: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

describe("The settings page", () => {
  const data = (settings: Record<string, unknown> = {}) =>
    ({ settings: { meal_options: ["Bœuf", "Poisson"], ...settings } }) as unknown as ManagementData;

  it("groups the settings under the dishes, Spotify, then the seating plan", () => {
    const { container } = page(<SettingsManager data={data()} act={vi.fn()} busy={false} />);
    expect(
      [...container.querySelectorAll(".admin-panel-head h3")].map((h) => h.textContent),
    ).toEqual([
      "État des lieux",
      "Le faire-part",
      "Plats proposés aux invités",
      "Spotify",
      "Visibilité du plan de table",
      "Description du site",
      "Icône du site",
      "Illustration des e-mails",
      "Animation de l’enveloppe",
      "Liens des messages",
      "Connexion : code par téléphone",
      "Connexion : mon accès",
      "Connexion : seconde vérification",
    ]);
    const group = (name: string) => screen.getByRole("region", { name });
    expect(within(group("Plats proposés aux invités")).getByLabelText("Plat 2")).toHaveValue(
      "Poisson",
    );
    const spotify = within(group("Spotify"));
    expect(spotify.getByLabelText("Dernier jour pour modifier les chansons")).toBeInTheDocument();
    expect(spotify.getByRole("checkbox", { name: /Une chanson au moins/ })).toBeInTheDocument();
    // The seating plan: its choice first, the text shown before publication under it.
    const seating = group("Visibilité du plan de table");
    const choice = within(seating).getByRole("combobox", {
      name: "Mise en avant du plan de table",
    });
    const text = within(seating).getByLabelText("Texte affiché avant la publication du placement");
    expect(choice.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Open or closed replies stay with the reply deadline.
    expect(
      within(group("Le faire-part")).getByRole("checkbox", { name: /Réponses ouvertes/ }),
    ).toBeChecked();
  });

  it("tests Spotify from the settings without saving them", async () => {
    calls.spotify.mockResolvedValue({ state: "ok", detail: "La recherche fonctionne." });
    const act = vi.fn();
    page(<SettingsManager data={data()} act={act} busy={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Tester la recherche Spotify" }));
    expect(await screen.findByText("La recherche fonctionne.")).toBeInTheDocument();
    expect(act).not.toHaveBeenCalled();
  });

  it("lets direct access from the addresses and numbers guests gave be switched off", () => {
    const act = vi.fn().mockResolvedValue(true);
    page(<SettingsManager data={data()} act={act} busy={false} />);
    const direct = screen.getByRole("checkbox", {
      name: /Accès direct aussi depuis les adresses et numéros des invités/,
    });
    // On unless it was switched off.
    expect(direct).toBeChecked();
    fireEvent.click(direct);
    expect(act).toHaveBeenCalledExactlyOnceWith({
      kind: "settings",
      values: { contactLinks: false },
    });
    cleanup();
    page(<SettingsManager data={data({ contact_links: false })} act={vi.fn()} busy={false} />);
    expect(screen.getByRole("checkbox", { name: /Accès direct aussi/ })).not.toBeChecked();
  });

  it("lets the envelope be shown at every opening of the card, the first time only, or never", () => {
    const act = vi.fn().mockResolvedValue(true);
    page(<SettingsManager data={data()} act={act} busy={false} />);
    const choices = within(screen.getByRole("radiogroup", { name: "Animation de l’enveloppe" }));
    expect(choices.getAllByRole("radio")).toHaveLength(3);
    // Nothing chosen yet: the first time only.
    expect(choices.getByRole("radio", { name: /Seulement la première fois/ })).toBeChecked();
    fireEvent.click(choices.getByRole("radio", { name: /À chaque ouverture du faire-part/ }));
    expect(act).toHaveBeenCalledExactlyOnceWith({
      kind: "settings",
      values: { envelope: "always" },
    });
    cleanup();
    page(<SettingsManager data={data({ envelope_animation: "off" })} act={vi.fn()} busy={false} />);
    expect(screen.getByRole("radio", { name: /Jamais/ })).toBeChecked();
  });

  it("writes short links unless they are switched off, and says what a short code costs", () => {
    const act = vi.fn().mockResolvedValue(true);
    page(<SettingsManager data={data()} act={act} busy={false} />);
    const short = screen.getByRole("checkbox", { name: /Liens courts/ });
    // On unless it was switched off.
    expect(short).toBeChecked();
    expect(short).toHaveAccessibleName(/\/invite\/nom-du-groupe\/xxxx/);
    expect(short).toHaveAccessibleName(
      /après 5\s+codes faux en une heure pour un groupe \(30 pour tout le site\)/,
    );
    fireEvent.click(short);
    expect(act).toHaveBeenCalledExactlyOnceWith({
      kind: "settings",
      values: { shortLinks: false },
    });
    cleanup();
    page(<SettingsManager data={data({ short_links: false })} act={vi.fn()} busy={false} />);
    expect(screen.getByRole("checkbox", { name: /Liens courts/ })).not.toBeChecked();
  });

  it("saves the illustration of the e-mails as soon as it is chosen, and removes it", async () => {
    const picture = "mail/12345678-aaaa-4bbb-8ccc-1234567890ab";
    page(
      <SettingsManager
        data={data({ mail_image: { path: picture, type: "image/png" } })}
        act={vi.fn()}
        busy={false}
      />,
    );
    const panel = within(screen.getByRole("region", { name: "Illustration des e-mails" }));
    expect(panel.getByAltText("Illustration actuelle des e-mails")).toHaveAttribute(
      "src",
      `${window.location.origin}/api/public/mail-image?v=12345678`,
    );
    calls.mailImage.mockResolvedValue({ path: "", type: "" });
    fireEvent.click(panel.getByRole("button", { name: "Retirer l’illustration" }));
    await vi.waitFor(() =>
      expect(calls.mailImage).toHaveBeenCalledExactlyOnceWith({
        data: { which: "mail", image: "remove" },
      }),
    );
    expect(await panel.findByText(/Illustration retirée/)).toBeInTheDocument();
    // A file that is not a picture is refused before anything is sent.
    fireEvent.change(panel.getByLabelText("Choisir l’illustration des e-mails"), {
      target: { files: [new File(["x"], "liste.pdf", { type: "application/pdf" })] },
    });
    expect(await panel.findByText("Choisissez une image JPEG, PNG ou WebP.")).toBeInTheDocument();
    expect(calls.mailImage).toHaveBeenCalledOnce();
  });

  it("lets the icon of the site be chosen, the thumbnail standing in until then", async () => {
    calls.mailImage.mockResolvedValue({ path: "", type: "" });
    page(<SettingsManager data={data()} act={vi.fn()} busy={false} />);
    const panel = within(screen.getByRole("region", { name: "Icône du site" }));
    expect(
      panel.getByText("Aucune icône choisie : la miniature du site est utilisée."),
    ).toBeInTheDocument();
    // A picture the browser cannot cut is sent as it is.
    const file = new File([new Uint8Array([137, 80, 78, 71])], "icone.png", { type: "image/png" });
    fireEvent.change(panel.getByLabelText("Choisir l’icône du site"), {
      target: { files: [file] },
    });
    await vi.waitFor(() => expect(calls.mailImage).toHaveBeenCalledOnce());
    expect(calls.mailImage.mock.calls[0]?.[0]).toMatchObject({
      data: { which: "icon", image: { type: "image/png" } },
    });
    expect(await panel.findByText("Icône enregistrée.")).toBeInTheDocument();
  });
});

describe("The replies page", () => {
  const church = "30000000-0000-4000-8000-000000000001";
  const dinner = "30000000-0000-4000-8000-000000000002";
  const guest = (id: string, name: string, group_id = "g1") => ({
    id,
    name,
    group_id,
    is_plus_one: false,
  });
  const reply = (guest_id: string, event_id: string, attending: boolean, meal = "") => ({
    id: `${guest_id}-${event_id}`,
    guest_id,
    event_id,
    group_id: guest_id === "p4" ? "g2" : "g1",
    attending,
    meal,
    dietary: "",
  });
  const data = {
    settings: {
      meal_options: ["Bœuf", "Poisson", "Végétarien", "Enfant"],
      programme: [
        {
          id: "ceremonie",
          title: { fr: "Un grand OUI" },
          rsvp: true,
          meal: false,
          eventId: church,
        },
        { id: "diner", title: { fr: "Repas assis" }, rsvp: true, meal: true, eventId: dinner },
      ],
    },
    groups: [
      { id: "g1", display_name: "Famille Exemple", preferred_language: "fr" },
      { id: "g2", display_name: "Sam Autre", preferred_language: "fr" },
    ],
    guests: [
      guest("p1", "Camille"),
      guest("p2", "Alex"),
      guest("p3", "Noa"),
      guest("p4", "Sam", "g2"),
    ],
    slots: [{ id: "s1", group_id: "g2", guest_id: null, state: "unanswered" }],
    events: [
      { id: church, name: { fr: "Église" }, published: true },
      { id: dinner, name: { fr: "Repas" }, published: true },
    ],
    eligibility: ["p1", "p2", "p3", "p4"].flatMap((guest_id) =>
      [church, dinner].map((event_id) => ({ guest_id, event_id })),
    ),
    responses: [
      reply("p1", church, true, "Enfant"),
      reply("p1", dinner, true, "Bœuf"),
      reply("p2", dinner, true, "Bœuf"),
      reply("p4", church, true),
      reply("p4", dinner, true),
    ],
    groupMessages: [],
    songs: [],
    sends: [],
    deliveries: [],
    recipients: [],
    contacts: [],
    tables: [],
    seats: [],
  } as unknown as ManagementData;

  it("counts every dish offered, between the moments and the groups", () => {
    page(<ReplyDashboard data={data} preview={vi.fn()} />);
    const title = screen.getByRole("heading", { name: "Choix des plats" });
    const dishes = within(screen.getByRole("region", { name: "Choix des plats" }));
    const counts = dishes
      .getAllByRole("listitem")
      .map((row) => [
        row.querySelector(".admin-row-name")?.textContent,
        row.querySelector(".admin-row-count")?.textContent,
      ]);
    expect(counts).toEqual([
      // A dish written at a moment without a dish is not counted.
      ["Bœuf", "2"],
      ["Poisson", "0"],
      ["Végétarien", "0"],
      ["Enfant", "0"],
      // Sam comes to the meal and has not chosen yet.
      ["Plat non précisé", "1"],
    ]);
    // After the moments, before the list of groups.
    const moments = screen.getByRole("heading", { name: "Présences par moment" });
    const firstGroup = screen.getAllByRole("button", { name: "Répondre pour ce groupe" })[0];
    expect(moments.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      firstGroup && title.compareDocumentPosition(firstGroup) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("frames each subject of the page, in the order the couple reads them", () => {
    page(<ReplyDashboard data={data} preview={vi.fn()} />);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Avancement des groupes",
      "Présences par moment",
      "Choix des plats",
      "Détail des réponses",
      "Chansons promises",
    ]);
    // Groups: one complete (Sam's reply is in, his place is not), so partial; the family partial too.
    const progress = within(screen.getByRole("region", { name: "Avancement des groupes" }));
    expect(
      [...progress.getAllByText(/^(Complet|Partiel|Sans réponse)$/)].map((label) => [
        label.textContent,
        label.previousElementSibling?.textContent,
      ]),
    ).toEqual([
      ["Complet", "0"],
      ["Partiel", "2"],
      ["Sans réponse", "0"],
    ]);
    // Moments: one row each, present, absent, without reply, invited.
    const table = within(screen.getByRole("region", { name: "Présences par moment" }));
    expect(
      table
        .getAllByRole("row")
        .slice(1)
        .map((row) => [...row.children].map((cell) => cell.textContent)),
    ).toEqual([
      ["Église", "2", "0", "2", "4"],
      ["Repas", "3", "0", "1", "4"],
    ]);
  });

  it("tells each group's replies person by person, and names once who is still awaited", () => {
    page(<ReplyDashboard data={data} preview={vi.fn()} />);
    const detail = within(screen.getByRole("region", { name: "Détail des réponses" }));
    const lines = detail.getAllByRole("listitem").map((line) => line.textContent);
    expect(lines).toEqual([
      // A dish written at a moment without a dish is left out here too.
      "Camille · Présent : Église, Repas · Bœuf",
      "Alex · Présent : Repas · Bœuf",
      "Sam · Présent : Église, Repas",
    ]);
    // Alex owes one moment, Noa all of hers: Noa is named alone.
    expect(detail.getByText("Manque : Alex (Église), Noa")).toBeInTheDocument();
    expect(detail.getByText("Manque : 1 place(s) supplémentaire(s)")).toBeInTheDocument();
    expect(detail.getAllByText("Partiel")).toHaveLength(2);
  });

  it("shows a dish as its name, then the rest of its menu line", () => {
    expect(dishLines("Pavé de bœuf, grenaille à l’ail fumé, jus bordelais")).toEqual([
      "Pavé de bœuf",
      "grenaille à l’ail fumé, jus bordelais",
    ]);
    expect(dishLines("Risotto aux asperges & tuile de parmesan")).toEqual([
      "Risotto aux asperges & tuile de parmesan",
      "",
    ]);
    expect(dishLines("Bar poêlé\nRisotto d’orzo, tian")).toEqual([
      "Bar poêlé",
      "Risotto d’orzo, tian",
    ]);
  });

  it("counts the reminder in people: those who owe a reply, and the places to confirm", () => {
    page(<ReplyDashboard data={data} preview={vi.fn()} />);
    // Alex (the church), Noa (both moments, once), and the additional place of the other group.
    const chase = screen.getByRole("button", { name: "Relancer 3 personne(s)" });
    fireEvent.click(chase);
    expect(
      screen.getByText(/Chacune est écrite\s+directement si elle a donné une adresse/),
    ).toBeInTheDocument();
    // The reminder opens ready: its goal, the groups that owe a reply, the page of the reply.
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("radio", { name: /^Relancer les réponses/ })).toBeChecked();
    expect(dialog.getByRole("combobox", { name: "Destinataires" })).toHaveTextContent(
      "Des groupes que je choisis",
    );
    expect(dialog.getByRole("checkbox", { name: "Famille Exemple" })).toBeChecked();
    expect(dialog.getByRole("checkbox", { name: "Sam Autre" })).toBeChecked();
    expect(dialog.getByRole("combobox", { name: "Réponse" })).toHaveTextContent(
      "Réponse manquante",
    );
    expect(dialog.getByRole("combobox", { name: "Le bouton du message ouvre" })).toHaveTextContent(
      "Votre réponse",
    );
    // Alex and Noa, and the place of the other group; nobody signs in for them in this example.
    expect(dialog.getByRole("status", { name: "Personnes concernées" })).toHaveTextContent(
      /2 personne\(s\) concernée\(s\) : 0 écrite\(s\) directement, 0 via le chef de famille de leur groupe, 2 injoignable\(s\)\. 1 place\(s\) supplémentaire\(s\)/,
    );
  });
});
