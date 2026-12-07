import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  defaultDressCode,
  readDressCode,
  readTravel,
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

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wedding.functions", () => ({ uploadProgrammeImage: vi.fn() }));

afterEach(() => {
  cleanup();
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
    expect(readTravel({})).toEqual({ intro: {}, places: [], stays: [] });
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

  const empty = { schedule: {}, parking: {}, notes: {}, image: "", imageUrl: "" };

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
    const church = screen.getByRole("heading", { name: "L’église" }).closest("article");
    if (!church) throw new Error("missing place");
    expect(within(church).getByText("Horaires")).toBeInTheDocument();
    expect(within(church).getByText("Cérémonie à 16h30")).toBeInTheDocument();
    expect(within(church).queryByText("Parking")).toBeNull();
    expect(within(church).getByRole("link", { name: "Itinéraire — L’église" })).toHaveAttribute(
      "href",
      expect.stringContaining("google.com/maps"),
    );
    const hotel = screen.getByRole("heading", { name: "Hôtel du Parc" }).closest("article");
    if (!hotel) throw new Error("missing lodging");
    expect(within(hotel).getByText("Luxe")).toBeInTheDocument();
    expect(within(hotel).getByText("180 €")).toBeInTheDocument();
    expect(within(hotel).queryByText("Hébergements disponibles")).toBeNull();
    expect(within(hotel).getByRole("link", { name: "Site web — Hôtel du Parc" })).toHaveTextContent(
      "hotel-exemple.fr",
    );
    // A lodging with only a name shows only its name.
    const cottage = screen.getByRole("heading", { name: "Gîte des Roches" }).closest("article");
    if (!cottage) throw new Error("missing lodging");
    expect(within(cottage).queryByRole("link")).toBeNull();
    expect(within(cottage).queryByText(/Prix indicatif/)).toBeNull();
    expect(cottage.querySelector(".standing-badge, img")).toBeNull();
  });

  const management = (settings: Record<string, unknown>, sections: unknown[] = []) =>
    ({ settings, programmeImages: {}, sections }) as unknown as ManagementData;

  it("lets the administrators describe a lodging and saves the whole page", () => {
    const save = vi.fn().mockResolvedValue(true);
    vi.spyOn(crypto, "randomUUID").mockReturnValue("123e4567-e89b-42d3-a456-426614174000");
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<TravelManager data={management({})} act={save} busy={false} />);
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
    fireEvent.click(screen.getByRole("button", { name: "Elevated" }));
    fireEvent.change(screen.getByLabelText("Prix indicatif de la nuit"), {
      target: { value: "120 €" },
    });
    fireEvent.change(screen.getByLabelText("Site web"), { target: { value: "hotel.fr" } });
    expect(screen.getByRole("status")).toHaveTextContent("https://");
    fireEvent.change(screen.getByLabelText("Site web"), { target: { value: "https://hotel.fr" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la page" }));
    const sent = save.mock.calls[0]?.[0] as {
      kind: string;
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
      },
    ]);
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
    render(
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
  it("starts with the couple's text and drawing", () => {
    const page = readDressCode({});
    expect(page).toBe(defaultDressCode);
    expect(page.body.fr).toContain("sortez vos plus belles tenues de soirée");
    expect(page.images).toEqual(["art:dresscode"]);
    const { container } = render(
      <DressCodeSection
        dressCode={{ body: page.body, images: [{ image: "art:dresscode", url: "" }] }}
        locale="fr"
        fallback="fr"
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Dress code" })).toBeInTheDocument();
    expect(screen.getByText("Pour elles").tagName).toBe("STRONG");
    expect(screen.getByText(/Merci de laisser les motifs fleuris de côté/)).toBeInTheDocument();
    // The words come first, the illustration underneath.
    const text = container.querySelector(".dress-text");
    const art = container.querySelector(".dress-art");
    expect(text && art && text.compareDocumentPosition(art) & 4).toBeTruthy();
  });

  it("lets the administrators hide the page or remove an illustration", () => {
    const save = vi.fn().mockResolvedValue(true);
    render(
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
      body: defaultDressCode.body,
      images: [],
    });
    expect(
      screen.getByRole("button", { name: "Remettre l’illustration d’origine" }),
    ).toBeInTheDocument();
  });
});
