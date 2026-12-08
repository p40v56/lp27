import { Suspense, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
vi.mock("@/lib/admin.functions", () => ({ adminOverview: () => Promise.resolve(overview) }));
vi.mock("@/lib/wedding.functions", () => ({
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
  createGuestInvitation: vi.fn(),
  issueInvitation: vi.fn(),
  guestInvitation: vi.fn(),
  requestGuestCode: vi.fn(),
  updateGuestDetails: vi.fn(),
  saveGuestContact: vi.fn(),
  saveGuestResponse: vi.fn(),
  savePlusOne: vi.fn(),
  saveGroupMessage: vi.fn(),
  shareMemoryNote: vi.fn(),
  uploadWeddingPhoto: vi.fn(),
  uploadProgrammeImage: vi.fn(),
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
    }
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
    expect(
      (await screen.findAllByRole("heading", { level: 3 })).map((title) => title.textContent),
    ).toEqual(["Traiteur", "Réponses invités", "Chansons", "Toutes les données"]);
    for (const button of screen.getAllByRole("button", { name: "Télécharger" }))
      fireEvent.click(button);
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
    expect(await screen.findByRole("textbox", { name: "Texte du dress code" })).toHaveTextContent(
      "sortez vos plus belles tenues de soirée",
    );
  });
});
