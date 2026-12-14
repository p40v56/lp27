import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { InvitationPage, PrivateInvitation } from "@/components/guest-invitation";
import { armEnvelope, disarmEnvelope, markEnvelopeOpened } from "@/lib/envelope";
import { supabase } from "@/integrations/supabase/client";
import { guestInvitation } from "@/lib/wedding.functions";
import { SettingsManager } from "@/components/admin-settings";
import type { InvitationData, ManagementData } from "@/lib/wedding.functions";

const calls = vi.hoisted(() => ({ navigate: vi.fn(), details: vi.fn() }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => calls.navigate,
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {} } }));
vi.mock("@/lib/admin.functions", () => ({ saveAdminPhone: vi.fn() }));
vi.mock("@/lib/spotify.functions", () => ({ spotifyTrackSearch: vi.fn(), checkSpotify: vi.fn() }));
vi.mock("@/lib/wedding.functions", () => ({
  schedulerStatus: async () => ({ key: false, seenAt: null }),
  saveSiteDescription: vi.fn(),
  savePublicPicture: vi.fn(),
  sendTestCode: vi.fn(),
  guestInvitation: vi.fn(),
  updateGuestDetails: calls.details,
  saveGuestContact: vi.fn(),
  saveGuestResponse: vi.fn(),
  savePlusOne: vi.fn(),
  uploadWeddingPhoto: vi.fn(),
  computeTravelDrives: vi.fn(),
  saveGroupMessage: vi.fn(),
  shareMemoryNote: vi.fn(),
  requestGuestCode: vi.fn(),
  verifyGuestPhoneCode: vi.fn(),
  verifyGuestEmailCode: vi.fn(),
}));

const group = "10000000-0000-4000-8000-000000000001";
const invitation = {
  viewerId: "viewer",
  postcardUrl: "",
  recipient: {
    id: "r",
    group_id: group,
    name: "Camille",
    preferred_language: "fr",
    sign_in_email: "c@example.com",
  },
  group: {
    id: group,
    display_name: "Famille Exemple",
    preferred_language: "fr",
    plus_one_slots: 0,
  },
  guests: [],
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
  programme: [],
  groupMessage: "",
  noMealEvents: [],
  songEvents: [],
  travel: { saved: false, intro: {}, places: [], stays: [] },
  dressCode: null,
  settings: {
    seatingPublished: false,
    seatingDate: "",
    weddingDay: false,
    defaultLanguage: "fr",
    coupleNames: "A & B",
    weddingDate: "2030-06-24",
    weddingVenue: "Somewhere",
    rsvpDeadline: "2030-12-30",
    songCutoff: "",
    mealOptions: [],
    songRequired: false,
    rsvpOpen: true,
  },
} as unknown as InvitationData;

function page(children: ReactNode) {
  return render(<QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Private invitation card", () => {
  it("is a single card with the language row and nothing above or below it", () => {
    const { container } = page(<PrivateInvitation data={invitation} view="card" />);
    expect(container.querySelector("header")).toBeNull();
    expect(container.querySelector("footer")).toBeNull();
    expect(container.querySelectorAll(".invitation-card")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "English" })).toBeInTheDocument();
    expect(screen.queryByText(/invitation officielle/i)).toBeNull();
    expect(screen.queryByText("Qui sera de la fête ?")).toBeNull();
  });

  it("keeps the deadline date together so the year never drops to its own line", () => {
    const { container } = page(<PrivateInvitation data={invitation} view="card" />);
    expect(container.querySelector('[data-block="deadline"]')?.textContent).toBe(
      "Merci de confirmer votre présence avant le 30\u00A0décembre\u00A02030.",
    );
  });

  it("opens the reply on its own page", () => {
    page(<PrivateInvitation data={invitation} view="card" />);
    fireEvent.click(screen.getByRole("button", { name: "Répondre à l’invitation" }));
    // The guest space opens on its first page, the programme.
    expect(calls.navigate).toHaveBeenCalledWith({ to: "/reponse" });
  });

  it("is first a sealed envelope, as often as the administrators chose", async () => {
    const auth = supabase.auth as unknown as Record<string, unknown>;
    auth["getUser"] = async () => ({ data: { user: { id: "viewer" } }, error: null });
    auth["getSession"] = async () => ({ data: { session: null } });
    const withMode = (envelope: string) =>
      vi
        .mocked(guestInvitation)
        .mockResolvedValue({
          ...invitation,
          settings: { ...invitation.settings, envelope },
        } as never);
    const card = () => screen.findByRole("button", { name: "Répondre à l’invitation" });
    const envelope = () => screen.queryByRole("dialog", { name: "Ouvrir l’invitation" });
    localStorage.clear();

    // The first time only: shown on a device that never opened it...
    withMode("first");
    page(<InvitationPage />);
    await card();
    expect(envelope()).toBeInTheDocument();
    cleanup();
    // ...and never again once it has, even arriving by a personal link.
    markEnvelopeOpened();
    armEnvelope();
    page(<InvitationPage />);
    await card();
    expect(envelope()).toBeNull();
    cleanup();

    // Every opening of the card: shown again on the same device.
    withMode("always");
    page(<InvitationPage />);
    await card();
    expect(envelope()).toBeInTheDocument();
    cleanup();
    // Never over the guest space, nor over an administrator's preview.
    page(<InvitationPage view="space" />);
    await screen.findByRole("navigation", { name: "Menu" });
    expect(envelope()).toBeNull();
    cleanup();
    page(<InvitationPage groupId={group} />);
    await card();
    expect(envelope()).toBeNull();
    cleanup();

    // Switched off: the card at once, on a device that never saw the envelope.
    localStorage.clear();
    withMode("off");
    page(<InvitationPage />);
    await card();
    expect(envelope()).toBeNull();
    localStorage.clear();
    disarmEnvelope();
  });

  it("carries the menu of a phone at the bottom of the card and of the guest space", async () => {
    const tabs = () => within(screen.getByRole("navigation", { name: "Menu" }));
    page(<PrivateInvitation data={invitation} view="card" />);
    expect(tabs().getByRole("button", { name: "Faire-part" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // From the card, a tab opens the guest space on its page.
    fireEvent.click(tabs().getByRole("button", { name: "Programme" }));
    expect(calls.navigate).toHaveBeenCalledWith({ to: "/reponse", hash: "itinerary" });
    cleanup();
    window.location.hash = "";
    const { container } = page(<PrivateInvitation data={invitation} view="space" />);
    expect(container.querySelector(".invitation-shell")).toHaveAttribute("data-tabs", "true");
    fireEvent.click(tabs().getByRole("button", { name: "Réponse" }));
    await waitFor(() =>
      expect(tabs().getByRole("button", { name: "Réponse" })).toHaveAttribute(
        "aria-current",
        "page",
      ),
    );
    expect(window.location.hash).toBe("#replies");
    window.location.hash = "";
  });

  it("shows the guest space in the same framed card, with the way back", () => {
    const { container } = page(<PrivateInvitation data={invitation} view="space" />);
    expect(container.querySelectorAll(".invitation-card-wide")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 2, name: "Le programme" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Le faire-part" }));
    expect(calls.navigate).toHaveBeenCalledWith({ to: "/invitation" });
  });

  it("saves the language a guest picks", async () => {
    calls.details.mockResolvedValue({ saved: true });
    page(<PrivateInvitation data={invitation} view="card" />);
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("button", { name: "RSVP" })).toBeInTheDocument();
    await waitFor(() =>
      expect(calls.details).toHaveBeenCalledWith({
        data: { kind: "language", groupId: group, locale: "en" },
      }),
    );
  });
});

describe("Guest space, one page per section", () => {
  const programme = [
    {
      id: "ceremonie",
      date: "2030-06-24",
      time: "16:30",
      title: { fr: "Un grand OUI" },
      body: { fr: "Rendez-vous à l’église." },
      image: "art:church",
      imageUrl: "",
      address: "",
      calendarStart: "",
    },
  ];
  const space = { ...invitation, programme } as unknown as InvitationData;
  const menu = () => screen.getByRole("navigation", { name: "Votre invitation" });
  const link = (name: string) => within(menu()).getByRole("link", { name });

  afterEach(() => {
    window.location.hash = "";
  });

  it("opens on the programme, the first entry of the menu", () => {
    const { container } = page(<PrivateInvitation data={space} view="space" />);
    const entries = within(menu())
      .getAllByRole("link")
      .map((entry) => entry.textContent);
    expect(entries).toEqual([
      "Le programme",
      "Votre réponse",
      "Vos chansons",
      "Trouver ma table",
      "Anecdote",
    ]);
    expect(link("Le programme")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { level: 2, name: "Le programme" })).toBeInTheDocument();
    expect(screen.getByText("Qui sera de la fête ?")).not.toBeVisible();
    expect(container.querySelector("#seating")).toBeNull();
    expect(container.querySelector("#photos")).toBeNull();
    expect(container.querySelector("#playlist")).toBeNull();
    // Directions and calendar belong to each moment now, not to the foot of the page.
    expect(screen.queryByRole("button", { name: /Ajouter à mon calendrier/ })).toBeNull();
  });

  it("shows one section at a time when the menu is used", async () => {
    const { container } = page(<PrivateInvitation data={space} view="space" />);
    fireEvent.click(link("Votre réponse"));
    await waitFor(() => expect(link("Votre réponse")).toHaveAttribute("aria-current", "page"));
    expect(window.location.hash).toBe("#replies");
    expect(screen.getByText("Qui sera de la fête ?")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Le programme" })).toBeNull();
    expect(container.querySelector("#seating")).toBeNull();

    fireEvent.click(link("Trouver ma table"));
    await waitFor(() => expect(container.querySelector("#seating")).not.toBeNull());
    expect(screen.getByText("Qui sera de la fête ?")).not.toBeVisible();
  });

  it("adds the dress code and the travel pages to the menu once they have something to show", async () => {
    const full = {
      ...space,
      dressCode: { body: { fr: "Tenue de <b>soirée</b>." }, images: [] },
      travel: {
        saved: true,
        intro: {},
        places: [],
        stays: [
          {
            id: "hotel",
            name: "Hôtel du Parc",
            image: "",
            imageUrl: "",
            website: "",
            address: "",
            standing: "standard",
            price: "",
            rooms: "",
            notes: {},
          },
        ],
      },
    } as unknown as InvitationData;
    page(<PrivateInvitation data={full} view="space" />);
    expect(
      within(menu())
        .getAllByRole("link")
        .map((entry) => entry.textContent),
    ).toEqual([
      "Le programme",
      "Votre réponse",
      "Dress code",
      "Venir et séjourner",
      "Vos chansons",
      "Trouver ma table",
      "Anecdote",
    ]);
    fireEvent.click(link("Dress code"));
    expect(
      await screen.findByRole("heading", { level: 2, name: "Dress code" }),
    ).toBeInTheDocument();
    expect(screen.getByText("soirée").tagName).toBe("STRONG");
    fireEvent.click(link("Venir et séjourner"));
    expect(await screen.findByRole("rowheader", { name: "Hôtel du Parc" })).toBeInTheDocument();
    expect(screen.getByText("Standard")).toBeInTheDocument();
  });

  it("shows the older free text only until the travel page is saved once", async () => {
    const sections = [
      { id: "s1", slug: "travel", title: { fr: "Venir" }, body: { fr: "Ancien texte libre" } },
    ];
    const before = { ...space, sections } as unknown as InvitationData;
    const first = page(<PrivateInvitation data={before} view="space" />);
    fireEvent.click(link("Venir et séjourner"));
    expect(await screen.findByText("Ancien texte libre")).toBeInTheDocument();
    first.unmount();
    window.location.hash = "";

    // Saved with one lodging: the cards replace the older text.
    const after = {
      ...space,
      sections,
      travel: {
        saved: true,
        intro: {},
        places: [],
        stays: [
          {
            id: "gite",
            name: "Gîte du Moulin",
            image: "",
            imageUrl: "",
            website: "",
            address: "",
            standing: "",
            price: "",
            rooms: "",
            notes: {},
          },
        ],
      },
    } as unknown as InvitationData;
    page(<PrivateInvitation data={after} view="space" />);
    fireEvent.click(link("Venir et séjourner"));
    expect(await screen.findByRole("rowheader", { name: "Gîte du Moulin" })).toBeInTheDocument();
    expect(screen.queryByText("Ancien texte libre")).toBeNull();
  });

  it("opens the page named in the address, as the table QR code does", async () => {
    window.location.hash = "seating";
    const { container } = page(<PrivateInvitation data={space} view="space" />);
    await waitFor(() => expect(container.querySelector("#seating")).not.toBeNull());
    expect(link("Trouver ma table")).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("Qui sera de la fête ?")).not.toBeVisible();
  });

  it("opens on the table plan on the wedding day", () => {
    const day = {
      ...space,
      settings: { ...space.settings, weddingDay: true },
    } as unknown as InvitationData;
    const { container } = page(<PrivateInvitation data={day} view="space" />);
    expect(container.querySelector("#seating")).not.toBeNull();
    expect(link("Trouver ma table")).toHaveAttribute("aria-current", "page");
  });

  it("titles the programme like the other sections, without the large red heading", async () => {
    window.location.hash = "itinerary";
    page(<PrivateInvitation data={space} view="space" />);
    const title = await screen.findByRole("heading", { level: 2, name: "Le programme" });
    expect(title).toHaveClass("font-display", "text-4xl");
    expect(title.closest(".programme-frise")).toBeNull();
    expect(screen.getByText("24 juin 2030")).toHaveClass("text-muted-foreground");
  });
});

describe("Dishes in the settings", () => {
  const management = { settings: {} } as unknown as ManagementData;

  it("adds dishes one by one and accepts a long menu line", async () => {
    const act = vi.fn().mockResolvedValue(true);
    const long =
      "Filet de bar rôti, écrasé de pommes de terre à l’huile d’olive, légumes de saison glacés et beurre blanc au citron confit";
    expect(long.length).toBeGreaterThan(80);
    page(<SettingsManager data={management} act={act} busy={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un plat" }));
    fireEvent.change(screen.getByLabelText("Plat 1"), { target: { value: long } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un plat" }));
    fireEvent.change(screen.getByLabelText("Plat 2"), { target: { value: "Risotto aux cèpes" } });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un plat" }));
    fireEvent.click(screen.getByRole("button", { name: "Retirer le plat 3" }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer les réglages" }));
    await waitFor(() => expect(act).toHaveBeenCalledOnce());
    expect(act.mock.calls[0]?.[0].values.mealOptions).toEqual([long, "Risotto aux cèpes"]);
  });
});
