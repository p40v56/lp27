import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  defaultDressCode,
  readDressCode,
  readTravel,
  splitDressBody,
  travelTemplate,
  validDressImage,
  validTravelImage,
  validWebsite,
} from "@/lib/site-pages";
import { promisesSong } from "@/lib/wedding-rules";
import { readProgramme } from "@/lib/programme";
import { DressCodeSection, TravelSection } from "@/components/guest-pages";
import { DressCodeManager, TravelManager } from "@/components/admin-pages";
import { TrackPlayer } from "@/components/spotify-player";
import type { ManagementData } from "@/lib/wedding.functions";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
const calls = vi.hoisted(() => ({ drives: vi.fn() }));
vi.mock("@/lib/wedding.functions", () => ({
  uploadProgrammeImage: vi.fn(),
  computeTravelDrives: calls.drives,
}));
/** The editors read and refresh the administration's data: they stand inside its cache. */
const page = (children: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>);

afterEach(() => {
  cleanup();
  calls.drives.mockReset();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("Song promise", () => {
  it("goes to guests coming to the dancing, or to anyone coming when no dancing is marked", () => {
    expect(promisesSong([], [])).toBe(false);
    expect(promisesSong(["church"], [])).toBe(true);
    expect(promisesSong(["church"], ["party"])).toBe(false);
    expect(promisesSong(["church", "party"], ["party"])).toBe(true);
  });

  it("takes the proposed dance party as the dancing in a programme saved earlier", () => {
    const [dinner, party] = readProgramme({
      programme: [
        { id: "diner", title: { fr: "Repas assis" } },
        { id: "soiree", title: { fr: "Soirée dansante" } },
      ],
    });
    expect(dinner?.dance).toBe(false);
    expect(party?.dance).toBe(true);
    expect(
      readProgramme({ programme: [{ id: "soiree", title: { fr: "Soirée" }, dance: false }] })[0]
        ?.dance,
    ).toBe(false);
  });
});

describe("One press to listen", () => {
  type Handler = (event: { data: Record<string, unknown> }) => void;

  it("starts the track itself, and shows Spotify's player only if nothing plays", async () => {
    vi.useFakeTimers();
    const handlers: Record<string, Handler> = {};
    const controller = {
      play: vi.fn(),
      destroy: vi.fn(),
      addListener: (event: string, handler: Handler) => {
        handlers[event] = handler;
      },
    };
    const created: { uri: string }[] = [];
    const states: string[] = [];
    const { container, unmount } = render(
      <TrackPlayer id="abc123" onState={(state) => states.push(state)} />,
    );
    // The page asks for Spotify's script; the test answers in its place.
    expect(
      document.querySelector('script[src="https://open.spotify.com/embed/iframe-api/v1"]'),
    ).not.toBeNull();
    const ready = (window as unknown as { onSpotifyIframeApiReady: (api: unknown) => void })
      .onSpotifyIframeApiReady;
    await act(async () => {
      ready({
        createController: (
          _element: HTMLElement,
          options: { uri: string },
          callback: (c: typeof controller) => void,
        ) => {
          created.push(options);
          callback(controller);
        },
      });
    });
    expect(created[0]?.uri).toBe("spotify:track:abc123");
    expect(controller.play).not.toHaveBeenCalled();
    act(() => handlers["ready"]?.({ data: {} }));
    expect(controller.play).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".song-player")).toHaveAttribute("data-visible", "false");

    // Sound started: the hidden player stays hidden, and its end gives the button back.
    act(() =>
      handlers["playback_update"]?.({ data: { isPaused: false, duration: 30000, position: 3000 } }),
    );
    act(() => vi.advanceTimersByTime(5000));
    expect(states).toEqual(["playing"]);
    expect(container.querySelector(".song-player")).toHaveAttribute("data-visible", "false");
    act(() =>
      handlers["playback_update"]?.({ data: { isPaused: true, duration: 30000, position: 30000 } }),
    );
    expect(states).toEqual(["playing", "ended"]);
    unmount();
    expect(controller.destroy).toHaveBeenCalled();

    // A browser that refuses to start the sound: the player appears to be pressed.
    const silent = render(<TrackPlayer id="abc123" onState={(state) => states.push(state)} />);
    await act(async () => {});
    act(() => vi.advanceTimersByTime(4100));
    expect(states.at(-1)).toBe("manual");
    expect(silent.container.querySelector(".song-player")).toHaveAttribute("data-visible", "true");
  });
});

describe("Travel and stay", () => {
  it("keeps only what can be trusted from the saved page", () => {
    const travel = readTravel({
      travel: {
        intro: { fr: "Bienvenue", de: "Willkommen" },
        places: [
          {
            id: "eglise",
            name: { fr: "L’église" },
            address: "  1 place de l’Église ",
            image: "photos/x",
          },
          { id: "eglise", name: { fr: "Doublon" } },
        ],
        stays: [
          {
            id: "hotel",
            name: " Hôtel du Parc ",
            website: "javascript:alert(1)",
            standing: "palace",
            price: "120 €",
            image: "travel/123e4567-e89b-42d3-a456-426614174000",
          },
        ],
      },
    });
    expect(travel.intro).toEqual({ fr: "Bienvenue" });
    expect(travel.places).toHaveLength(1);
    expect(travel.places[0]).toMatchObject({ address: "1 place de l’Église", image: "" });
    expect(travel.stays[0]).toMatchObject({
      name: "Hôtel du Parc",
      website: "",
      standing: "",
      price: "120 €",
      image: "travel/123e4567-e89b-42d3-a456-426614174000",
    });
    expect(readTravel({})).toEqual({
      intro: {},
      places: [],
      stays: [],
      driveTo: "",
      driveLabel: {},
      driveAuto: false,
    });
  });

  it("accepts only ordinary web addresses and pictures of its own folder", () => {
    expect(validWebsite("https://www.hotel-exemple.fr/chambres")).toBe(true);
    expect(validWebsite("")).toBe(true);
    expect(validWebsite("javascript:alert(1)")).toBe(false);
    expect(validWebsite("hotel-exemple.fr")).toBe(false);
    expect(validTravelImage("travel/123e4567-e89b-42d3-a456-426614174000")).toBe(true);
    expect(validTravelImage("photos/123e4567-e89b-42d3-a456-426614174000")).toBe(false);
    expect(validTravelImage("art:church")).toBe(true);
    expect(validTravelImage("art:dresscode")).toBe(false);
    expect(validDressImage("art:dresscode")).toBe(true);
    expect(validDressImage("travel/123e4567-e89b-42d3-a456-426614174000")).toBe(false);
  });

  const empty = { label: {}, schedule: {}, parking: {}, notes: {}, image: "", imageUrl: "" };

  it("shows a place and a lodging with the fields that were filled in, and nothing else", () => {
    render(
      <TravelSection
        legacy=""
        locale="fr"
        fallback="fr"
        travel={{
          saved: true,
          intro: { fr: "Tout se passe à <b>Nainville</b>." },
          places: [
            {
              ...empty,
              id: "eglise",
              name: { fr: "L’église" },
              address: "1 place de l’Église, 91750 Nainville",
              schedule: { fr: "Cérémonie à 16h30" },
            },
          ],
          stays: [
            {
              id: "hotel",
              name: "Hôtel du Parc",
              image: "",
              imageUrl: "",
              website: "https://www.hotel-exemple.fr/chambres",
              address: "",
              standing: "luxe",
              price: "180 €",
              rooms: "",
              notes: {},
            },
            {
              id: "gite",
              name: "Gîte des Roches",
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
        }}
      />,
    );
    expect(screen.getByText("Nainville").tagName).toBe("STRONG");
    expect(
      screen.getByRole("heading", { level: 3, name: "Les lieux de la journée" }),
    ).toBeVisible();
    const church = screen.getByRole("heading", { name: "L’église" }).closest("article");
    if (!church) throw new Error("missing place");
    // One line each for the times and the address; nothing for the parking, which was left empty.
    expect(
      within(church)
        .getAllByRole("listitem")
        .map((line) => line.textContent),
    ).toEqual(["Horaires : Cérémonie à 16h30", "1 place de l’Église, 91750 Nainville"]);
    expect(within(church).queryByText(/Parking/)).toBeNull();
    expect(church.querySelector(".travel-kicker")).toBeNull();
    expect(within(church).getByRole("link", { name: "Itinéraire — L’église" })).toHaveAttribute(
      "href",
      expect.stringContaining("google.com/maps"),
    );
    // The lodgings are a table: one row each, a dash where nothing was written.
    const table = screen.getByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Hébergement", "Catégorie", "Tarif / nuit", "Site internet", "Itinéraire"]);
    const row = (name: string) => {
      const found = within(table).getByRole("rowheader", { name }).closest("tr");
      if (!found) throw new Error("missing lodging");
      return found;
    };
    const cells = (name: string) => [...row(name).children].map((cell) => cell.textContent);
    expect(cells("Hôtel du Parc")).toEqual(["Hôtel du Parc", "Luxe", "180 €", "Voir le site", "—"]);
    expect(
      within(row("Hôtel du Parc")).getByRole("link", { name: "Voir le site — Hôtel du Parc" }),
    ).toHaveAttribute("href", "https://www.hotel-exemple.fr/chambres");
    // A lodging with only a name shows only its name.
    expect(cells("Gîte des Roches")).toEqual(["Gîte des Roches", "—", "—", "—", "—"]);
    expect(within(row("Gîte des Roches")).queryByRole("link")).toBeNull();
    expect(row("Gîte des Roches").querySelector(".standing-badge, img")).toBeNull();
    // No drive was worked out: neither its column nor its note is shown.
    expect(screen.queryByText(/Durée estimée/)).toBeNull();
  });

  it("gives the drive to the reception, the route from each lodging, and names what a place is for", () => {
    const place = (id: string, label: string, name: string, address: string) => ({
      ...empty,
      id,
      label: { fr: label },
      name: { fr: name },
      address,
    });
    const stay = (id: string, name: string, address: string, drive: number, more = {}) => ({
      id,
      name,
      image: "",
      imageUrl: "",
      website: "",
      address,
      standing: "" as const,
      price: "",
      rooms: "",
      notes: {},
      drive,
      ...more,
    });
    render(
      <TravelSection
        legacy=""
        locale="fr"
        fallback="fr"
        travel={{
          saved: true,
          intro: {},
          driveTo: "chateau",
          driveCredit: true,
          driveLabel: { fr: "En voiture jusqu’au château" },
          places: [
            place("eglise", "Cérémonie", "L’église", "1 place de l’Église, 00000 Ville"),
            place("chateau", "Réception", "Le château", "2 allée du Château, 00000 Ville"),
          ],
          stays: [
            stay("hotel", "Hôtel du Parc", "3 rue du Parc, 00000 Ville", 12, {
              standing: "elevated",
              price: "220 €",
              rooms: "12 chambres",
              notes: { fr: "Code « MARIAGE »" },
            }),
            stay("gite", "Gîte du Moulin", "4 chemin du Moulin, 00000 Ville", 75),
            stay("chambres", "Les Tilleuls", "", 0),
          ],
        }}
      />,
    );
    expect(
      [...document.querySelectorAll(".travel-kicker")].map((kicker) => kicker.textContent),
    ).toEqual(["Cérémonie", "Réception"]);
    const table = within(screen.getByRole("table"));
    // The couple's own heading for the drive column, between the price and the website.
    expect(table.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Hébergement",
      "Catégorie",
      "Tarif / nuit",
      "En voiture jusqu’au château",
      "Site internet",
      "Itinéraire",
    ]);
    const cells = (name: RegExp) =>
      [...(table.getByRole("rowheader", { name }).closest("tr")?.children ?? [])].map(
        (cell) => cell.textContent,
      );
    expect(cells(/Hôtel du Parc/)).toEqual([
      "Hôtel du ParcHébergements disponibles : 12 chambres",
      "Supérieur",
      "220 €Code « MARIAGE »",
      "12 min",
      "—",
      "Voir le trajet",
    ]);
    expect(cells(/Gîte du Moulin/)[3]).toBe("1 h 15");
    // No address: no drive, and no route to offer.
    expect(cells(/Les Tilleuls/).slice(3)).toEqual(["—", "—", "—"]);
    // The route opens the drive itself, from the lodging to the place of the reception.
    const route = table.getByRole("link", { name: "Voir le trajet — Hôtel du Parc" });
    const link = new URL(route.getAttribute("href") ?? "");
    expect(link.origin + link.pathname).toBe("https://www.google.com/maps/dir/");
    expect(link.searchParams.get("origin")).toBe("3 rue du Parc, 00000 Ville");
    expect(link.searchParams.get("destination")).toBe("2 allée du Château, 00000 Ville");
    expect(link.searchParams.get("travelmode")).toBe("driving");
    // What the minutes are, where they lead, and whose data they come from.
    expect(
      screen.getByText(/Durée estimée en voiture depuis l’hébergement jusqu’à : Le château\./),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Données © les contributeurs d’OpenStreetMap" }),
    ).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
    expect(screen.getByText(/Trajets calculés avec OSRM/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Corriger la carte" })).toHaveAttribute(
      "href",
      "https://www.openstreetmap.org/fixthemap",
    );
  });

  it("credits nobody for minutes the couple typed themselves", () => {
    render(
      <TravelSection
        legacy=""
        locale="fr"
        fallback="fr"
        travel={{
          saved: true,
          intro: {},
          driveTo: "chateau",
          driveCredit: false,
          places: [
            {
              ...empty,
              id: "chateau",
              label: {},
              name: { fr: "Le château" },
              address: "2 allée du Château, 00000 Ville",
            },
          ],
          stays: [
            {
              id: "hotel",
              name: "Hôtel du Parc",
              image: "",
              imageUrl: "",
              website: "",
              address: "",
              standing: "",
              price: "",
              rooms: "",
              notes: {},
              drive: 20,
            },
          ],
        }}
      />,
    );
    expect(
      screen.getByRole("columnheader", { name: /En voiture jusqu’au lieu de réception/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "20 min" })).toBeInTheDocument();
    expect(screen.getByText(/Durée estimée en voiture/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /OpenStreetMap/ })).toBeNull();
    expect(screen.queryByText(/OSRM/)).toBeNull();
  });

  it("leaves the drive column out while no drive is known, and still offers the route", () => {
    render(
      <TravelSection
        legacy=""
        locale="fr"
        fallback="fr"
        travel={{
          saved: true,
          intro: {},
          driveTo: "chateau",
          driveLabel: {},
          places: [
            {
              ...empty,
              id: "chateau",
              label: {},
              name: { fr: "Le château" },
              address: "2 allée du Château, 00000 Ville",
            },
          ],
          stays: [
            {
              id: "hotel",
              name: "Hôtel du Parc",
              image: "",
              imageUrl: "",
              website: "",
              address: "3 rue du Parc, 00000 Ville",
              standing: "",
              price: "",
              rooms: "",
              notes: {},
              drive: 0,
            },
          ],
        }}
      />,
    );
    const table = within(screen.getByRole("table"));
    expect(table.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Hébergement",
      "Catégorie",
      "Tarif / nuit",
      "Site internet",
      "Itinéraire",
    ]);
    expect(screen.queryByText(/Durée estimée/)).toBeNull();
    expect(screen.queryByRole("link", { name: /OpenStreetMap/ })).toBeNull();
    expect(
      new URL(
        table.getByRole("link", { name: "Voir le trajet — Hôtel du Parc" }).getAttribute("href") ??
          "",
      ).searchParams.get("destination"),
    ).toBe("2 allée du Château, 00000 Ville");
  });

  const management = (settings: Record<string, unknown>, sections: unknown[] = []) =>
    ({ settings, programmeImages: {}, sections }) as unknown as ManagementData;

  it("lets the administrators describe a lodging and saves the whole page", () => {
    const save = vi.fn().mockResolvedValue(true);
    vi.spyOn(crypto, "randomUUID").mockReturnValue("123e4567-e89b-42d3-a456-426614174000");
    vi.spyOn(window, "confirm").mockReturnValue(true);
    page(<TravelManager data={management({})} act={save} busy={false} />);
    // An example page is proposed as a start, and says so; nothing of it is saved yet.
    expect(screen.getByText("exemples inventés")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "L’église" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Le château" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Hôtel du Parc/ })).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    // The examples are cleared here, to start from the two places alone.
    for (const name of [/Hôtel du Parc/, /Auberge des Roches/, /Gîte du Moulin/, /Les Tilleuls/]) {
      fireEvent.click(screen.getByRole("button", { name }));
      fireEvent.click(screen.getByRole("button", { name: "Supprimer cet hébergement" }));
    }
    fireEvent.change(screen.getByLabelText("Parking"), {
      target: { value: "Parking gratuit devant l’église" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un hébergement" }));
    expect(screen.getByRole("button", { name: "Enregistrer la page" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Nom de l’hébergement"), {
      target: { value: "Hôtel du Parc" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Supérieur" }));
    fireEvent.change(screen.getByLabelText("Prix indicatif de la nuit"), {
      target: { value: "120 €" },
    });
    fireEvent.change(screen.getByLabelText("Site web"), { target: { value: "hotel.fr" } });
    expect(screen.getByRole("status")).toHaveTextContent("https://");
    fireEvent.change(screen.getByLabelText("Site web"), { target: { value: "https://hotel.fr" } });
    // The drive can simply be typed: whole minutes, ten hours at most.
    const minutes = screen.getByLabelText(
      "Trajet en voiture jusqu’au lieu d’arrivée, en minutes (facultatif)",
    );
    fireEvent.change(minutes, { target: { value: "9000" } });
    expect(minutes).toHaveValue(600);
    fireEvent.change(minutes, { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la page" }));
    const sent = save.mock.calls[0]?.[0] as {
      kind: string;
      driveAuto: boolean;
      places: { id: string; parking: Record<string, string> }[];
      stays: Record<string, unknown>[];
    };
    expect(sent.kind).toBe("travel");
    expect(sent.places.map((p) => p.id)).toEqual(["eglise", "chateau"]);
    expect(sent.places[0]?.parking).toEqual({ fr: "Parking gratuit devant l’église" });
    expect(sent.stays).toEqual([
      {
        id: "123e4567-e89b-42d3-a456-426614174000",
        name: "Hôtel du Parc",
        image: "",
        website: "https://hotel.fr",
        address: "",
        standing: "elevated",
        price: "120 €",
        rooms: "",
        notes: {},
        driveMinutes: 20,
      },
    ]);
    // The lookup by the public services stays off until the couple ticks it.
    expect(sent.driveAuto).toBe(false);
  });
});

describe("Drives worked out when the travel page is saved", () => {
  const management = (settings: Record<string, unknown>) =>
    ({ settings, programmeImages: {}, sections: [] }) as unknown as ManagementData;

  it("asks for the missing drives right after the save, until none is left", async () => {
    const save = vi.fn().mockResolvedValue(true);
    calls.drives
      .mockResolvedValueOnce({ done: 2, remaining: 1, unknown: [], problem: "" })
      .mockResolvedValueOnce({
        done: 0,
        remaining: 0,
        unknown: ["Chemin du Moulin, 00000 Votre ville"],
        problem: "",
      });
    page(<TravelManager data={management({})} act={save} busy={false} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /Calculer automatiquement les trajets/ }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la page" }));
    expect(
      await screen.findByText(
        /Adresse\(s\) introuvable\(s\) : Chemin du Moulin, 00000 Votre ville/,
      ),
    ).toBeInTheDocument();
    // The page first, then the drives: twice, since the first answer said one lodging was left.
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0]?.[0]).toMatchObject({
      kind: "travel",
      driveTo: "chateau",
      driveAuto: true,
    });
    expect(calls.drives.mock.calls).toEqual([
      [{ data: { origin: window.location.origin } }],
      [{ data: { origin: window.location.origin } }],
    ]);
  });

  it("asks for nothing when the page was not saved, and stops on a service that fails", async () => {
    const refused = vi.fn().mockResolvedValue(false);
    const first = page(<TravelManager data={management({})} act={refused} busy={false} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /Calculer automatiquement les trajets/ }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la page" }));
    await vi.waitFor(() => expect(refused).toHaveBeenCalledOnce());
    expect(calls.drives).not.toHaveBeenCalled();
    first.unmount();
    calls.drives.mockResolvedValue({
      done: 0,
      remaining: 3,
      unknown: [],
      problem: "Recherche d’adresse : réponse 503",
    });
    page(
      <TravelManager data={management({})} act={vi.fn().mockResolvedValue(true)} busy={false} />,
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Calculer automatiquement les trajets/ }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la page" }));
    expect(
      await screen.findByText(/Le calcul s’est arrêté \(Recherche d’adresse/),
    ).toBeInTheDocument();
    // One call only: a service that fails is not asked again in a loop.
    expect(calls.drives).toHaveBeenCalledOnce();
  });

  it("asks the public services for nothing while the couple has not switched the lookup on", async () => {
    const save = vi.fn().mockResolvedValue(true);
    page(<TravelManager data={management({})} act={save} busy={false} />);
    const choice = screen.getByRole("checkbox", { name: /Calculer automatiquement les trajets/ });
    expect(choice).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la page" }));
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(save.mock.calls[0]?.[0]).toMatchObject({ kind: "travel", driveAuto: false });
    await Promise.resolve();
    expect(calls.drives).not.toHaveBeenCalled();
    // Nothing to recalculate either while it is off, even on a saved page with its addresses.
    expect(screen.getByRole("button", { name: "Recalculer les trajets" })).toBeDisabled();
    cleanup();
    page(<TravelManager data={management({ travel: travelTemplate() })} act={save} busy={false} />);
    const panel = within(screen.getByRole("region", { name: "Trajet en voiture" }));
    expect(panel.getByRole("button", { name: "Recalculer les trajets" })).toBeDisabled();
    expect(panel.getAllByRole("listitem")[0]).toHaveTextContent("Calcul désactivé");
  });

  it("shows where each saved lodging stands, and lets the arrival and the heading be chosen", () => {
    const example = travelTemplate();
    const hotel = example.stays[0];
    if (!hotel) throw new Error("missing example");
    const settings = {
      travel: {
        ...example,
        driveAuto: true,
        stays: example.stays.map((stay, index) =>
          index === 3 ? { ...stay, driveMinutes: 20 } : stay,
        ),
      },
      travel_drives: {
        stays: {
          [hotel.id]: {
            minutes: 12,
            key: `${hotel.address}\nAllée du Château, 00000 Votre ville`,
          },
          "exemple-gite": {
            minutes: 0,
            key: "Chemin du Moulin, 00000 Votre ville\nAllée du Château, 00000 Votre ville",
          },
        },
        geo: {},
      },
    };
    page(<TravelManager data={management(settings)} act={vi.fn()} busy={false} />);
    const panel = within(screen.getByRole("region", { name: "Trajet en voiture" }));
    expect(panel.getAllByRole("listitem").map((line) => line.textContent)).toEqual([
      "Hôtel du Parc2 rue du Parc, 00000 Votre ville12 min",
      // No address: nothing to work out.
      "Auberge des RochesSans adresse—",
      // Looked up, and not found.
      "Gîte du MoulinChemin du Moulin, 00000 Votre villeAdresse introuvable ou sans route",
      // Typed by the couple: shown as it is, address or not.
      "Chambres d’hôtes Les TilleulsSans adresse20 min (écrit à la main)",
    ]);
    expect(panel.getByRole("checkbox", { name: /Calculer automatiquement/ })).toBeChecked();
    expect(panel.getByRole("button", { name: "Recalculer les trajets" })).toBeEnabled();
    // The arrival is the place chosen; the column keeps the couple's own heading.
    expect(panel.getByRole("combobox", { name: "Lieu d’arrivée des trajets" })).toHaveTextContent(
      "Le château",
    );
    expect(panel.getByLabelText("Intitulé de la colonne (facultatif)")).toHaveAttribute(
      "placeholder",
      "En voiture jusqu’au lieu de réception",
    );
    // The usage policy of the address service is one click away.
    expect(panel.getByRole("link", { name: "Nominatim" })).toHaveAttribute(
      "href",
      "https://operations.osmfoundation.org/policies/nominatim/",
    );
    expect(panel.getByRole("link", { name: "OSRM" })).toHaveAttribute(
      "href",
      "https://routing.openstreetmap.de/about.html",
    );
  });
});

describe("Example travel page", () => {
  it("holds no real name of the wedding, and survives being saved as it is", () => {
    const example = travelTemplate();
    expect(JSON.stringify(example)).not.toMatch(/Nainville|Vizioz|Philippe|L[ée]a|2027/);
    expect(example.places.map((p) => p.image)).toEqual(["art:church", "art:chateau"]);
    expect(example.stays.map((s) => s.standing)).toEqual(["luxe", "elevated", "standard", ""]);
    // Nothing is dropped when it is read back the way a saved page is.
    expect(readTravel({ travel: example })).toEqual(example);
  });
});

describe("Travel page and the older free text", () => {
  it("carries the text of the Content tab into the introduction, to be edited in one place", () => {
    const save = vi.fn().mockResolvedValue(true);
    calls.drives.mockResolvedValue({ done: 0, remaining: 0, unknown: [], problem: "" });
    page(
      <TravelManager
        data={
          {
            settings: {},
            programmeImages: {},
            sections: [
              {
                id: "s1",
                slug: "travel",
                title: { fr: "Venir" },
                body: { fr: "Navette à 15h <gare>" },
              },
            ],
          } as unknown as ManagementData
        }
        act={save}
        busy={false}
      />,
    );
    expect(screen.getByText(/pas encore été enregistrée/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la page" }));
    const sent = save.mock.calls[0]?.[0] as { intro: Record<string, string> };
    // The example introduction comes first, the couple's own older text after it.
    expect(sent.intro["fr"]).toMatch(/^Tout se passe à quelques minutes/);
    expect(sent.intro["fr"]).toMatch(/\n\nNavette à 15h &lt;gare&gt;$/);
  });
});

describe("Dress code", () => {
  it("starts with the couple's words and drawing: a line, a band, a card for her and one for him", () => {
    const page = readDressCode({});
    expect(page).toBe(defaultDressCode);
    expect(page.tagline.fr).toBe("Tenue de soirée, couleur bienvenue !");
    expect(page.images).toEqual(["art:dresscode"]);
    for (const locale of ["fr", "en", "ar", "ar-Latn"] as const)
      for (const key of ["tagline", "note", "her", "him"] as const)
        expect(page[key][locale], `${key} ${locale}`).toBeTruthy();
    const { container } = render(
      <DressCodeSection
        dressCode={{ ...page, images: [{ image: "art:dresscode", url: "" }] }}
        locale="fr"
        fallback="fr"
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Dress code" })).toBeInTheDocument();
    expect(container.querySelector(".dress-tagline")).toHaveTextContent(
      "Tenue de soirée, couleur bienvenue !",
    );
    expect(container.querySelector(".dress-band")).toHaveTextContent(
      "Pour toutes les tenues : merci de laisser les motifs fleuris de côté.",
    );
    // The two cards are named for her and for him, never "Femme" and "Homme".
    expect(
      screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent),
    ).toEqual(["Pour elles", "Pour eux"]);
    expect(screen.queryByText(/Femme|Homme/)).toBeNull();
    const [her, him] = [...container.querySelectorAll(".dress-card")];
    // Her card keeps its two paragraphs apart.
    expect(
      [...(her?.querySelectorAll(".dress-card-text") ?? [])].map((p) => p.textContent),
    ).toEqual([
      "Robe longue de soirée et talons.",
      "En pantalon : tailleur ou ensemble de soirée avec une veste assortie, courte ou façon tunique.",
    ]);
    expect(him).toHaveTextContent("Smoking ou costume deux ou trois pièces");
    // The cards come first, the illustration beside them.
    const cards = container.querySelector(".dress-cards");
    const art = container.querySelector(".dress-art");
    expect(cards && art && cards.compareDocumentPosition(art) & 4).toBeTruthy();
    expect(container.querySelector(".dress-layout")).toHaveAttribute("data-art", "true");
  });

  it("names the cards in the reader's language and shows only what was written", () => {
    const { container, unmount } = render(
      <DressCodeSection
        dressCode={{ her: { en: "Long dress." }, body: {}, images: [] }}
        locale="en"
        fallback="fr"
        headingLevel="h3"
      />,
    );
    // Inside a preview the page title is one level down, and the cards follow it.
    expect(screen.getByRole("heading", { level: 3, name: "Dress code" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual([
      "For her",
    ]);
    expect(container.querySelector(".dress-tagline, .dress-band, .dress-art")).toBeNull();
    expect(container.querySelector(".dress-layout")).toHaveAttribute("data-art", "false");
    unmount();
    for (const [locale, her, him] of [
      ["ar", "للصبايا", "للشباب"],
      ["ar-Latn", "Lal sabaya", "Lal shabeb"],
    ] as const) {
      const view = render(
        <DressCodeSection
          dressCode={{ her: { fr: "x" }, him: { fr: "y" }, body: {}, images: [] }}
          locale={locale}
          fallback="fr"
        />,
      );
      expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
        her,
        him,
      ]);
      view.unmount();
    }
  });

  it("reads a dress code saved as one text into the line, the cards and the band", () => {
    const old =
      "Pour notre mariage, sortez vos plus belles tenues.\n\n" +
      "<b>Pour elles</b> - robe longue.\n\n" +
      "<b>Pour eux</b> — Costume.\n\n" +
      "<b>Pour toutes les tenues</b> - Merci d’éviter le blanc.\n\n" +
      "À très vite.";
    expect(splitDressBody(old)).toEqual({
      tagline: "Pour notre mariage, sortez vos plus belles tenues.",
      her: "Robe longue.",
      him: "Costume.",
      note: "Pour toutes les tenues : merci d’éviter le blanc.",
      body: "À très vite.",
    });
    // A text without such paragraphs stays whole, under the title.
    expect(splitDressBody("Venez comme vous êtes.\n\n<b>Important</b> : pas de blanc.")).toEqual({
      tagline: "",
      her: "",
      him: "",
      note: "",
      body: "Venez comme vous êtes.\n\n<b>Important</b> : pas de blanc.",
    });
    const page = readDressCode({
      dress_code: { published: true, body: { fr: old, en: "Come as you are." }, images: [] },
    });
    expect(page.her).toEqual({ fr: "Robe longue." });
    expect(page.note).toEqual({ fr: "Pour toutes les tenues : merci d’éviter le blanc." });
    expect(page.body).toEqual({ fr: "À très vite.", en: "Come as you are." });
    // Saved since with its cards, even emptied: nothing is read out of the free text any more.
    expect(
      readDressCode({ dress_code: { published: true, her: {}, body: { fr: old }, images: [] } }),
    ).toMatchObject({ her: {}, him: {}, tagline: {}, note: {}, body: { fr: old } });
  });

  it("lets the administrators hide the page or remove an illustration", () => {
    const save = vi.fn().mockResolvedValue(true);
    page(
      <DressCodeManager
        data={{ settings: {}, programmeImages: {} } as unknown as ManagementData}
        act={save}
        busy={false}
      />,
    );
    expect(screen.getByRole("button", { name: "Enregistrer la page" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retirer cette illustration" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Afficher la page/ }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la page" }));
    expect(save).toHaveBeenCalledExactlyOnceWith({
      kind: "dressCode",
      published: false,
      tagline: defaultDressCode.tagline,
      note: defaultDressCode.note,
      her: defaultDressCode.her,
      him: defaultDressCode.him,
      body: {},
      images: [],
    });
    expect(
      screen.getByRole("button", { name: "Remettre l’illustration d’origine" }),
    ).toBeInTheDocument();
  });
});
