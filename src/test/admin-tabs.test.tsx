import { Suspense, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuditLog } from "@/components/admin-replies";
import type { ManagementData } from "@/lib/wedding.functions";
import { AdminDashboard } from "@/components/admin-dashboard";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const overview = {
  guests: [],
  groups: [],
  events: [],
  settings: {},
  audit: [],
  responses: [],
  slots: [],
  services: { resendConnected: false, spotifyConnected: false },
};
const management = {
  groups: [],
  guests: [],
  recipients: [],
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
};

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {} } }));
vi.mock("@/lib/spotify.functions", () => ({ spotifyTrackSearch: vi.fn(), checkSpotify: vi.fn() }));
vi.mock("@/lib/admin.functions", () => ({
  adminOverview: () => Promise.resolve(overview),
  saveAdminPhone: vi.fn(),
}));
vi.mock("@/lib/wedding.functions", () => ({
  schedulerStatus: async () => ({ key: false, seenAt: null }),
  saveSiteDescription: vi.fn(),
  savePublicPicture: vi.fn(),
  sendTestCode: vi.fn(),
  weddingManagement: () => Promise.resolve(management),
  manageWedding: vi.fn(),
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

const downloads = vi.hoisted(() => ({ xlsx: vi.fn() }));
vi.mock("@/lib/xlsx", async (original) => ({
  ...(await original<typeof import("@/lib/xlsx")>()),
  downloadXlsx: downloads.xlsx,
}));

afterEach(() => {
  cleanup();
  downloads.xlsx.mockReset();
});

describe("Administrators' tabs", () => {
  it("shows content under every tab of the menu", async () => {
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <Suspense fallback={<p>…</p>}>
          <AdminDashboard email="admin@example.com" />
        </Suspense>
      </QueryClientProvider>,
    );
    const menu = await screen.findByRole("navigation", { name: "Administration" });
    const tabs = within(menu).getAllByRole("button");
    expect(tabs.map((tab) => tab.textContent)).toContain("Venir et séjourner");
    expect(tabs.map((tab) => tab.textContent)).toContain("Dress code");
    expect(tabs.map((tab) => tab.textContent)).toContain("Invitation");
    // Services are no longer a page of their own.
    expect(tabs.map((tab) => tab.textContent)).not.toContain("Services");
    for (const tab of tabs) {
      fireEvent.click(tab);
      // Each tab brings at least one section title of its own below the menu.
      const [title] = await screen.findAllByRole("heading", { level: 2 });
      if (!title) throw new Error(`tab "${tab.textContent}" is empty`);
      expect(title.textContent, `tab "${tab.textContent}"`).toBeTruthy();
      expect(
        menu.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
        `tab "${tab.textContent}"`,
      ).toBeTruthy();
      expect(
        screen.queryByText("Impossible de charger ces informations."),
        `tab "${tab.textContent}"`,
      ).toBeNull();
      if (tab.textContent === "Vue d’ensemble") continue;
      // Every page but the first is built the same way: its title at the top, then its subjects,
      // each in a frame named by its band.
      const head = document.querySelector(".admin-page-head h2");
      expect(head, `tab "${tab.textContent}"`).toBe(title);
      const frames = [...document.querySelectorAll("main .admin-panel")];
      expect(frames.length, `tab "${tab.textContent}"`).toBeGreaterThan(0);
      for (const frame of frames) {
        const band = frame.querySelector(":scope > .admin-panel-head h3");
        expect(band?.textContent, `tab "${tab.textContent}"`).toBeTruthy();
        expect(frame.getAttribute("aria-labelledby"), `tab "${tab.textContent}"`).toBe(band?.id);
      }
    }
  });

  it("tells a change in the journal with the names the couple knows", async () => {
    const data = {
      groups: [{ id: "g1", display_name: "Famille Exemple" }],
      guests: [{ id: "p1", name: "Camille", group_id: "g1" }],
      recipients: [],
      audit: [
        {
          id: "a1",
          record_type: "wedding_responses",
          record_id: "r1",
          actor_user_id: null,
          recorded_at: "2027-01-01T10:00:00Z",
          old_value: { guest_id: "p1", attending: false, meal: "", version: 1 },
          new_value: { guest_id: "p1", attending: true, meal: "Bœuf", version: 2, inconnu: 3 },
        },
      ],
    } as unknown as ManagementData;
    render(<AuditLog data={data} />);
    const journal = within(screen.getByRole("region", { name: "Modifications" }));
    expect(journal.getByRole("article").querySelector("p")).toHaveTextContent(
      "Réponse · modification · Camille · Famille Exemple",
    );
    expect(journal.getAllByRole("listitem").map((line) => line.textContent)).toEqual([
      "Présence : non → oui",
      "Plat : — → Bœuf",
      // A column without a name of its own keeps the one it has; technical ones stay out.
      "inconnu : — → 3",
    ]);
  });

  it("offers every export as an Excel workbook", async () => {
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <Suspense fallback={<p>…</p>}>
          <AdminDashboard email="admin@example.com" />
        </Suspense>
      </QueryClientProvider>,
    );
    const menu = await screen.findByRole("navigation", { name: "Administration" });
    fireEvent.click(within(menu).getByRole("button", { name: "Exports" }));
    const files = within(await screen.findByRole("region", { name: "Fichiers Excel (.xlsx)" }));
    const buttons = files.getAllByRole("button", { name: /^Télécharger : / });
    // One row per file; each button says which file it downloads.
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Télécharger : Traiteur",
      "Télécharger : Réponses invités",
      "Télécharger : Chansons",
      "Télécharger : Toutes les données",
    ]);
    for (const button of buttons) fireEvent.click(button);
    expect(
      downloads.xlsx.mock.calls.map(([name, sheets]) => [
        name,
        (sheets as { name: string }[]).map((sheet) => sheet.name).slice(0, 2),
      ]),
    ).toEqual([
      ["traiteur.xlsx", ["Traiteur"]],
      ["reponses-invites.xlsx", ["Réponses invités"]],
      ["chansons.xlsx", ["Chansons"]],
      ["mariage-export.xlsx", ["Groupes", "Invités"]],
    ]);
  });

  it("opens the travel and dress code editors", async () => {
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <Suspense fallback={<p>…</p>}>
          <AdminDashboard email="admin@example.com" />
        </Suspense>
      </QueryClientProvider>,
    );
    const menu = await screen.findByRole("navigation", { name: "Administration" });
    fireEvent.click(within(menu).getByRole("button", { name: "Venir et séjourner" }));
    expect(await screen.findByRole("button", { name: /Hôtel du Parc/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enregistrer la page" })).toBeEnabled();
    fireEvent.click(within(menu).getByRole("button", { name: "Dress code" }));
    expect(await screen.findByRole("textbox", { name: "Pour elles" })).toHaveTextContent(
      "Robe longue de soirée et talons.",
    );
    expect(screen.getByLabelText("Accroche, sous le titre")).toHaveValue(
      "Tenue de soirée, couleur bienvenue !",
    );
  });

  const open = (signOut?: () => void) =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <Suspense fallback={<p>…</p>}>
          <AdminDashboard email="admin@example.com" {...(signOut ? { signOut } : {})} />
        </Suspense>
      </QueryClientProvider>,
    );

  it("lays the menu down the side: the overview, then three named groups", async () => {
    open();
    const menu = await screen.findByRole("navigation", { name: "Administration" });
    const group = (name: string) =>
      within(within(menu).getByRole("group", { name }))
        .getAllByRole("button")
        .map((button) => button.textContent);
    expect(within(menu).getAllByRole("button")[0]).toHaveTextContent("Vue d’ensemble");
    expect(group("Réception")).toEqual(["Invités", "Réponses", "Placement", "Messages"]);
    expect(group("Espace invités")).toEqual([
      "Invitation",
      "Programme",
      "Venir et séjourner",
      "Dress code",
      "Souvenirs",
      "Autres pages",
    ]);
    expect(group("Administration")).toEqual(["Réglages", "Exports", "Journal"]);
    // The page shown is the one marked in the menu, and the only one.
    const current = () =>
      within(menu)
        .getAllByRole("button")
        .filter((button) => button.getAttribute("aria-current") === "page")
        .map((button) => button.textContent);
    expect(current()).toEqual(["Vue d’ensemble"]);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Le carnet du mariage");
    fireEvent.click(within(menu).getByRole("button", { name: "Exports" }));
    expect(current()).toEqual(["Exports"]);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Le carnet du mariage · Exports",
    );
    // On a small screen the menu sits behind one button, which a choice closes again.
    const toggle = screen.getByRole("button", { name: /^Menu/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(within(menu).getByRole("button", { name: "Journal" }));
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("lists on the first page what is left to prepare, each line with its page", async () => {
    open();
    const list = within(await screen.findByRole("list"));
    const lines = list.getAllByRole("listitem").map((line) => line.textContent);
    // Nothing is set up in this notebook: every line is still to do, none is ticked.
    expect(lines).toHaveLength(4);
    expect(lines.every((line) => line?.startsWith("À faire : "))).toBe(true);
    expect(screen.queryByText("Tout est prêt.")).toBeNull();
    // The number of administrators is not known here: nothing is said about it.
    expect(lines.join(" ")).not.toContain("administrateur");
    fireEvent.click(
      within(
        list.getByText(/Demander une réponse sur au moins un moment/).closest("li")!,
      ).getByRole("button", { name: "Programme" }),
    );
    expect(
      await screen.findByRole("heading", { level: 2, name: /programme/i }),
    ).toBeInTheDocument();
  });

  it("keeps the account behind one button: the address, and the way out", async () => {
    const signOut = vi.fn();
    open(signOut);
    const account = await screen.findByRole("button", { name: "Compte" });
    expect(screen.queryByText("admin@example.com")).toBeNull();
    fireEvent.click(account);
    expect(screen.getByText("admin@example.com")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Déconnexion" }));
    expect(signOut).toHaveBeenCalledOnce();
    // Escape closes it again.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("admin@example.com")).toBeNull();
    expect(screen.getByRole("link", { name: "Retour au jardin" })).toHaveAttribute("href", "/");
  });
});
