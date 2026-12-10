import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AdminWeddingSuite } from "@/components/admin-wedding-suite";

const calls = vi.hoisted(() => ({ manage: vi.fn() }));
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
  events: [],
  eligibility: [],
  responses: [],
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

describe("Choosing who signs in for a group", () => {
  it("offers the group's guests, starting with the one who does not sign in yet", async () => {
    calls.manage.mockResolvedValue({ saved: true });
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Destinataire" }));
    const dialog = within(await screen.findByRole("dialog"));
    const guest = dialog.getByRole("combobox", { name: "Invité du groupe" });
    expect([...guest.querySelectorAll("option")].map((o) => o.textContent).filter(Boolean)).toEqual(
      ["Camille Exemple", "Alex Exemple"],
    );
    // Camille signs in already: Alex is proposed, with the address he gave and the access still free.
    expect(guest).toHaveValue("p2");
    expect(dialog.getByLabelText("Adresse de connexion")).toHaveValue("alex@example.com");
    expect(dialog.getByRole("combobox", { name: "Numéro d’accès" })).toHaveValue("2");
    // No free field for a name: a recipient is one of the guests.
    expect(dialog.queryByLabelText("Nom")).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    await vi.waitFor(() =>
      expect(calls.manage).toHaveBeenCalledExactlyOnceWith({
        data: {
          kind: "recipient",
          groupId: "g1",
          name: "Alex Exemple",
          email: "alex@example.com",
          slot: 2,
          locale: "fr",
        },
      }),
    );
  });

  it("takes the name and the address of the guest chosen", async () => {
    calls.manage.mockResolvedValue({ saved: true });
    const groups = await open();
    fireEvent.click(groups.getByRole("button", { name: "Famille Martin" }));
    fireEvent.click(screen.getByRole("button", { name: "Destinataire" }));
    const dialog = within(await screen.findByRole("dialog"));
    const guest = dialog.getByRole("combobox", { name: "Invité du groupe" });
    expect(guest).toHaveValue("p3");
    fireEvent.change(guest, { target: { value: "p4" } });
    // Noé gave no address: the one typed stays, and is required.
    fireEvent.change(dialog.getByLabelText("Adresse de connexion"), {
      target: { value: "noe@example.com" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    await vi.waitFor(() =>
      expect(calls.manage).toHaveBeenCalledExactlyOnceWith({
        data: {
          kind: "recipient",
          groupId: "g2",
          name: "Noé Martin",
          email: "noe@example.com",
          slot: 1,
          locale: "en",
        },
      }),
    );
  });

  it("keeps a recipient recorded under another name until a guest is chosen", async () => {
    calls.manage.mockResolvedValue({ saved: true });
    const groups = await open();
    fireEvent.click(groups.getByRole("button", { name: "Lou Seul" }));
    fireEvent.click(
      within(screen.getByRole("region", { name: "Destinataires d’accès" })).getByRole("button", {
        name: "Modifier",
      }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    const guest = dialog.getByRole("combobox", { name: "Invité du groupe" });
    expect(guest).toHaveValue("__current");
    expect(guest).toHaveTextContent("Louise (pas dans les invités du groupe)");
    fireEvent.change(guest, { target: { value: "p5" } });
    // Once a guest is chosen, the old name is no longer offered; the address already recorded stays.
    expect(guest).not.toHaveTextContent("Louise");
    fireEvent.click(dialog.getByRole("button", { name: "Enregistrer" }));
    await vi.waitFor(() =>
      expect(calls.manage).toHaveBeenCalledExactlyOnceWith({
        data: {
          kind: "recipient",
          groupId: "g3",
          name: "Lou Seul",
          email: "louise@example.com",
          slot: 2,
          locale: "fr",
          id: "r2",
        },
      }),
    );
  });
});
