import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AdminWeddingSuite } from "@/components/admin-wedding-suite";
import { importColumns } from "@/lib/guest-import";
import { xlsxFile } from "@/lib/xlsx";

const calls = vi.hoisted(() => ({ manage: vi.fn() }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
const management = vi.hoisted(() => ({
  groups: [
    { id: "g1", display_name: "Famille Exemple", plus_one_slots: 0, preferred_language: "fr" },
    { id: "g2", display_name: "Famille Martin", plus_one_slots: 0, preferred_language: "en" },
    { id: "g3", display_name: "Lou Seul", plus_one_slots: 0, preferred_language: "fr" },
  ],
  guests: [
    {
      id: "p1",
      group_id: "g1",
      name: "Camille Exemple",
      email: "camille@example.com",
      whatsapp: "",
      is_plus_one: false,
    },
    {
      id: "p2",
      group_id: "g1",
      name: "Alex Exemple",
      email: "alex@example.com",
      whatsapp: "",
      is_plus_one: false,
    },
    {
      id: "p3",
      group_id: "g2",
      name: "Élodie Martin",
      email: "",
      whatsapp: "",
      is_plus_one: false,
    },
    { id: "p4", group_id: "g2", name: "Noé Martin", email: "", whatsapp: "", is_plus_one: false },
    { id: "p5", group_id: "g3", name: "Lou Seul", email: "", whatsapp: "", is_plus_one: false },
  ],
  recipients: [
    {
      id: "r1",
      group_id: "g1",
      name: "Camille Exemple",
      sign_in_email: "camille@example.com",
      recipient_slot: 1,
      user_id: null,
      revoked_at: null,
      preferred_language: "fr",
    },
    {
      id: "r2",
      group_id: "g3",
      name: "Louise",
      sign_in_email: "louise@example.com",
      recipient_slot: 2,
      user_id: null,
      revoked_at: null,
      preferred_language: "fr",
    },
  ],
  events: [
    { id: "e1", name: { fr: "Cérémonie" }, published: true },
    { id: "e2", name: { fr: "Dîner" }, published: true },
    { id: "e3", name: { fr: "Brunch" }, published: false },
  ],
  eligibility: [
    { guest_id: "p1", event_id: "e1" },
    { guest_id: "p1", event_id: "e2" },
    { guest_id: "p2", event_id: "e1" },
    { guest_id: "p2", event_id: "e2" },
    { guest_id: "p2", event_id: "e3" },
  ],
  responses: [
    { guest_id: "p1", event_id: "e1", attending: true },
    { guest_id: "p1", event_id: "e2", attending: false },
    { guest_id: "p2", event_id: "e1", attending: null },
  ],
  songs: [],
  contacts: [],
  slots: [],
  sections: [],
  tables: [],
  seats: [],
  photos: [],
  groupMessages: [],
  sends: [],
  deliveries: [],
  settings: {},
  programmeImages: {},
  audit: [],
}));

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {} } }));
vi.mock("@/lib/admin.functions", () => ({ saveAdminPhone: vi.fn() }));
vi.mock("@/lib/spotify.functions", () => ({ spotifyTrackSearch: vi.fn(), checkSpotify: vi.fn() }));
vi.mock("@/lib/wedding.functions", () => ({
  schedulerStatus: async () => ({ key: false, seenAt: null }),
  saveSiteDescription: vi.fn(),
  savePublicPicture: vi.fn(),
  sendTestCode: vi.fn(),
  weddingManagement: () => Promise.resolve(management),
  manageWedding: calls.manage,
  prepareMessage: vi.fn(),
  startSend: vi.fn(),
  continueSend: vi.fn(),
  retrySend: vi.fn(),
  sendTestEmail: vi.fn(),
  sendTestWhatsApp: vi.fn(),
  scheduleSend: vi.fn(),
  cancelScheduledSend: vi.fn(),
  sendMessageTest: vi.fn(),
  createGuestInvitation: vi.fn(),
  issueInvitation: vi.fn(),
  guestInvitation: vi.fn(),
  requestGuestCode: vi.fn(),
  verifyGuestPhoneCode: vi.fn(),
  verifyGuestEmailCode: vi.fn(),
  updateGuestDetails: vi.fn(),
  saveGuestContact: vi.fn(),
  saveGuestResponse: vi.fn(),
  savePlusOne: vi.fn(),
  saveGroupMessage: vi.fn(),
  shareMemoryNote: vi.fn(),
  uploadWeddingPhoto: vi.fn(),
  uploadProgrammeImage: vi.fn(),
  computeTravelDrives: vi.fn(),
  uploadInvitationArt: vi.fn(),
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
      <option value="" />
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  ),
}));

afterEach(() => {
  cleanup();
  calls.manage.mockReset();
});

async function open() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AdminWeddingSuite tab="groups" />
    </QueryClientProvider>,
  );
  return within(await screen.findByRole("region", { name: "Groupes" }));
}
const listed = (groups: ReturnType<typeof within>) =>
  groups.queryAllByRole("button").map((button: HTMLElement) => button.textContent);

describe("Finding a group by one of its guests", () => {
  it("offers the guest search under the group search", async () => {
    const groups = await open();
    const [first, second] = groups.getAllByRole("searchbox");
    expect(first).toHaveAccessibleName("Rechercher un groupe");
    expect(second).toHaveAccessibleName("Rechercher un invité");
    expect(listed(groups)).toEqual(["Famille Exemple", "Famille Martin", "Lou Seul"]);
  });

  it("keeps the groups where that guest is, names the guest, and shows that group", async () => {
    const groups = await open();
    // Neither capitals nor accents matter.
    fireEvent.change(groups.getByRole("searchbox", { name: "Rechercher un invité" }), {
      target: { value: "elodie" },
    });
    expect(listed(groups)).toEqual(["Famille MartinÉlodie Martin"]);
    expect(screen.getByRole("region", { name: "Famille Martin" })).toBeInTheDocument();
    // A family name shared by a group: every guest who carries it is named.
    fireEvent.change(groups.getByRole("searchbox", { name: "Rechercher un invité" }), {
      target: { value: "EXEMPLE" },
    });
    expect(listed(groups)).toEqual(["Famille ExempleCamille Exemple, Alex Exemple"]);
    expect(screen.getByRole("region", { name: "Famille Exemple" })).toBeInTheDocument();
    // Both searches narrow the list together.
    fireEvent.change(groups.getByRole("searchbox", { name: "Rechercher un groupe" }), {
      target: { value: "martin" },
    });
    expect(listed(groups)).toEqual([]);
    expect(groups.getByText("Aucun groupe ne correspond à cette recherche.")).toBeInTheDocument();
    // Emptied, the guest search leaves the group search alone, and names nobody.
    fireEvent.change(groups.getByRole("searchbox", { name: "Rechercher un invité" }), {
      target: { value: "" },
    });
    expect(listed(groups)).toEqual(["Famille Martin"]);
  });
});

describe("The head of family of a group", () => {
  const panel = () => within(screen.getByRole("region", { name: "Chef de famille" }));

  it("names the head of family, and offers to add one only to a group that has none", async () => {
    const groups = await open();
    // Camille holds the access of her group: she is its head of family, and no other can be added.
    expect(panel().getByText("Camille Exemple")).toBeInTheDocument();
    expect(panel().queryByRole("button", { name: "Chef de famille" })).toBeNull();
    const guests = within(screen.getByRole("list", { name: "Invités du groupe" }));
    expect(
      within(guests.getByText("Camille Exemple").closest("li") as HTMLElement).getByText(
        "Chef de famille",
      ),
    ).toBeInTheDocument();
    // She has no number yet: said in so many words.
    expect(panel().getByRole("alert")).toHaveTextContent("Numéro WhatsApp manquant");
    fireEvent.click(groups.getByRole("button", { name: "Famille Martin" }));
    expect(panel().getByText(/n’a pas encore de chef de famille/)).toBeInTheDocument();
    expect(panel().getByRole("button", { name: "Chef de famille" })).toBeInTheDocument();
  });

  it("wants the address and the number of the head of family, with the word that they agreed", async () => {
    calls.manage.mockResolvedValue({ saved: true });
    const groups = await open();
    fireEvent.click(groups.getByRole("button", { name: "Famille Martin" }));
    fireEvent.click(panel().getByRole("button", { name: "Chef de famille" }));
    const dialog = within(await screen.findByRole("dialog"));
    const guest = dialog.getByRole("combobox", { name: "Invité du groupe" });
    expect([...guest.querySelectorAll("option")].map((o) => o.textContent).filter(Boolean)).toEqual(
      ["Élodie Martin", "Noé Martin"],
    );
    // No free field for a name: the head of family is one of the guests. The first one is offered.
    expect(dialog.queryByLabelText("Nom")).toBeNull();
    expect(guest).toHaveValue("p3");
    fireEvent.change(guest, { target: { value: "p4" } });
    expect(dialog.getByLabelText("Adresse e-mail")).toBeRequired();
    expect(dialog.getByLabelText("Numéro WhatsApp")).toBeRequired();
    // One head of family for a group: no access number to choose any more.
    expect(dialog.queryByRole("combobox", { name: "Numéro d’accès" })).toBeNull();
    fireEvent.change(dialog.getByLabelText("Adresse e-mail"), {
      target: { value: "noe@example.com" },
    });
    fireEvent.change(dialog.getByLabelText("Numéro WhatsApp"), {
      target: { value: "+33612345678" },
    });
    // A number is only written with its owner's agreement.
    const save = dialog.getByRole("button", { name: "Enregistrer" });
    expect(save).toBeDisabled();
    fireEvent.click(dialog.getByRole("checkbox", { name: /a accepté de recevoir les messages/ }));
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await vi.waitFor(() =>
      expect(calls.manage).toHaveBeenCalledExactlyOnceWith({
        data: {
          kind: "recipient",
          groupId: "g2",
          name: "Noé Martin",
          email: "noe@example.com",
          whatsapp: "+33612345678",
          consent: true,
          slot: 1,
          locale: "en",
        },
      }),
    );
  });

  it("keeps an access recorded under another name until a guest is chosen", async () => {
    calls.manage.mockResolvedValue({ saved: true });
    const groups = await open();
    fireEvent.click(groups.getByRole("button", { name: "Lou Seul" }));
    fireEvent.click(panel().getByRole("button", { name: "Modifier" }));
    const dialog = within(await screen.findByRole("dialog"));
    const guest = dialog.getByRole("combobox", { name: "Invité du groupe" });
    expect(guest).toHaveValue("__current");
    expect(guest).toHaveTextContent("Louise (pas dans les invités du groupe)");
    fireEvent.change(guest, { target: { value: "p5" } });
    // Once a guest is chosen, the old name is no longer offered; the address already recorded stays.
    expect(guest).not.toHaveTextContent("Louise");
    fireEvent.change(dialog.getByLabelText("Numéro WhatsApp"), {
      target: { value: "+33611223344" },
    });
    fireEvent.click(dialog.getByRole("checkbox", { name: /a accepté de recevoir les messages/ }));
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    await vi.waitFor(() =>
      expect(calls.manage).toHaveBeenCalledExactlyOnceWith({
        data: {
          kind: "recipient",
          groupId: "g3",
          name: "Lou Seul",
          email: "louise@example.com",
          whatsapp: "+33611223344",
          consent: true,
          slot: 2,
          locale: "fr",
          id: "r2",
        },
      }),
    );
  });
});

describe("The guests of a group", () => {
  const row = (name: string) =>
    within(
      within(screen.getByRole("list", { name: "Invités du groupe" }))
        .getByText(name)
        .closest("li") as HTMLElement,
    );

  it("shows each guest's reply to each moment that asks for one, or that it is awaited", async () => {
    await open();
    const replies = (name: string) =>
      within(screen.getByRole("list", { name: `Réponses de ${name}` }))
        .getAllByRole("listitem")
        .map((item) => item.textContent);
    expect(replies("Camille Exemple")).toEqual(["CérémoniePrésent", "DînerAbsent"]);
    // No reply, or a reply left open: awaited. The brunch asks for no reply: it is not listed.
    expect(replies("Alex Exemple")).toEqual(["CérémonieEn attente", "DînerEn attente"]);
    expect(
      within(screen.getByRole("region", { name: "Famille Exemple" })).getByText(
        /2 réponse\(s\) reçue\(s\) sur 4/,
      ),
    ).toBeInTheDocument();
  });

  it("says whose messages go to the head of family", async () => {
    const groups = await open();
    fireEvent.click(groups.getByRole("button", { name: "Famille Martin" }));
    expect(
      row("Noé Martin").getByText("Sans coordonnées : ses messages vont au chef de famille"),
    ).toBeInTheDocument();
  });

  it("lets a guest's address and number be written, the number only with their agreement", async () => {
    calls.manage.mockResolvedValue({ saved: true });
    await open();
    fireEvent.click(row("Alex Exemple").getByRole("button", { name: "Modifier" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByLabelText("Adresse e-mail (facultatif)")).toHaveValue("alex@example.com");
    const number = dialog.getByLabelText("Numéro WhatsApp (facultatif)");
    expect(number).not.toBeRequired();
    // Nothing new to agree to as long as no number is written.
    expect(dialog.queryByRole("checkbox", { name: /a accepté/ })).toBeNull();
    fireEvent.change(number, { target: { value: "+33612345678" } });
    const save = dialog.getByRole("button", { name: "Enregistrer" });
    expect(save).toBeDisabled();
    fireEvent.click(dialog.getByRole("checkbox", { name: /a accepté de recevoir les messages/ }));
    fireEvent.click(save);
    await vi.waitFor(() =>
      expect(calls.manage).toHaveBeenCalledExactlyOnceWith({
        data: {
          kind: "guest",
          groupId: "g1",
          name: "Alex Exemple",
          events: ["e1", "e2", "e3"],
          email: "alex@example.com",
          whatsapp: "+33612345678",
          consent: true,
          id: "p2",
        },
      }),
    );
  });
});

describe("Importing the guest list from a file", () => {
  // The file as a browser hands it over: its name, and its bytes.
  const workbook = (rows: (string | number)[][]) => {
    const bytes = xlsxFile([{ name: "Invités", headers: [...importColumns], rows }]);
    return { name: "invites.xlsx", arrayBuffer: async () => bytes.buffer } as unknown as File;
  };
  const choose = (file: File) =>
    fireEvent.change(screen.getByLabelText("Fichier des invités"), { target: { files: [file] } });

  it("reads an Excel workbook, shows what it would do, and applies it once confirmed", async () => {
    calls.manage.mockImplementation(async ({ data }: { data: { kind: string } }) =>
      data.kind === "group" ? { saved: true, id: "g9" } : { saved: true },
    );
    await open();
    choose(
      workbook([
        ["Famille Neuve", "oui", "Yan Neuve", "EN", "yan@example.com", 33612345678],
        ["Famille Neuve", "", "Zoé Neuve", "", "", ""],
        ["Famille Exemple", "", "Alex Exemple", "", "", "+33698765432"],
      ]),
    );
    const dialog = within(await screen.findByRole("dialog"));
    expect(
      within(dialog.getByRole("list", { name: "Lignes du fichier" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "Famille Neuve (nouveau groupe) · Yan Neuve · Nouvel invité · Chef de familleyan@example.com · +33612345678",
      "Famille Neuve (nouveau groupe) · Zoé Neuve · Nouvel invité",
      "Famille Exemple · Alex Exemple · Mise à jour+33698765432",
    ]);
    // Numbers are in the file: nothing is imported without the word that their owners agreed.
    const confirm = dialog.getByRole("button", { name: "Confirmer l’import" });
    expect(confirm).toBeDisabled();
    fireEvent.click(dialog.getByRole("checkbox", { name: /ont accepté de recevoir les messages/ }));
    fireEvent.click(confirm);
    await vi.waitFor(() => expect(calls.manage).toHaveBeenCalledTimes(5));
    expect(calls.manage.mock.calls.map(([call]) => call.data)).toEqual([
      { kind: "group", name: "Famille Neuve", locale: "en", slots: 0 },
      {
        kind: "guest",
        groupId: "g9",
        name: "Yan Neuve",
        events: ["e1", "e2", "e3"],
        email: "yan@example.com",
        whatsapp: "+33612345678",
        consent: true,
      },
      {
        kind: "recipient",
        groupId: "g9",
        name: "Yan Neuve",
        email: "yan@example.com",
        whatsapp: "+33612345678",
        consent: true,
        slot: 1,
        locale: "en",
      },
      { kind: "guest", groupId: "g9", name: "Zoé Neuve", events: ["e1", "e2", "e3"] },
      // A guest already in the group is updated: the events chosen stay, the address on file too.
      {
        kind: "guest",
        groupId: "g1",
        name: "Alex Exemple",
        events: ["e1", "e2", "e3"],
        id: "p2",
        whatsapp: "+33698765432",
        consent: true,
      },
    ]);
    expect(await screen.findByText(/Import terminé/)).toBeInTheDocument();
  });

  it("imports nothing while a group has no head of family", async () => {
    await open();
    choose(
      workbook([
        ["Famille Neuve", "", "Yan Neuve", "", "", ""],
        ["Famille Neuve", "", "Zoé Neuve", "", "", ""],
      ]),
    );
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("Aucun chef de famille indiqué pour ce groupe")).toBeInTheDocument();
    expect(dialog.getByRole("alert")).toHaveTextContent("1 ligne(s) à corriger");
    expect(dialog.getByRole("button", { name: "Confirmer l’import" })).toBeDisabled();
    expect(calls.manage).not.toHaveBeenCalled();
  });

  it("says when a file is not a guest list", async () => {
    await open();
    choose({ name: "liste.csv", text: async () => "Prénom;Ville\nYan;Paris" } as unknown as File);
    expect(
      await screen.findByText("Colonnes « Groupe » et « Nom » introuvables sur la première ligne."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
