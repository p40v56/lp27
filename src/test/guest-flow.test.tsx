import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { GroupRsvp } from "@/components/group-rsvp";
import { Seating } from "@/components/seating-plan";
import { PrivatePostcard } from "@/components/private-postcard";
import { Memories } from "@/components/guest-memories";
import type { InvitationData } from "@/lib/wedding.functions";

const calls = vi.hoisted(() => ({
  contact: vi.fn(),
  response: vi.fn(),
  plusOne: vi.fn(),
  details: vi.fn(),
  search: vi.fn(),
  note: vi.fn(),
  upload: vi.fn(),
  groupNote: vi.fn(),
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wedding.functions", () => ({
  saveGuestContact: calls.contact,
  saveGuestResponse: calls.response,
  savePlusOne: calls.plusOne,
  updateGuestDetails: calls.details,
  shareMemoryNote: calls.note,
  uploadWeddingPhoto: calls.upload,
  saveGroupMessage: calls.groupNote,
}));
vi.mock("@/lib/spotify.functions", () => ({
  spotifyTrackSearch: calls.search,
  checkSpotify: vi.fn(),
}));

const group = "10000000-0000-4000-8000-000000000001";
const camille = "20000000-0000-4000-8000-000000000001";
const alex = "20000000-0000-4000-8000-000000000002";
const wedding = "30000000-0000-4000-8000-000000000001";

function invitation(
  overrides: Record<string, unknown> = {},
  settings: Record<string, unknown> = {},
) {
  const guest = (id: string, name: string) => ({
    id,
    group_id: group,
    name,
    is_plus_one: false,
    first_name: name.split(" ")[0],
    last_name: "Exemple",
    email: `${name.split(" ")[0]?.toLowerCase()}@example.com`,
    whatsapp: "+33612345678",
  });
  return {
    viewerId: "viewer",
    postcardUrl: "",
    // Camille is the one signed in: her card comes first.
    recipient: { name: "Camille Exemple", sign_in_email: "camille@example.com" },
    group: {
      id: group,
      display_name: "Famille Exemple",
      preferred_language: "en",
      plus_one_slots: 0,
    },
    guests: [guest(camille, "Camille Exemple"), guest(alex, "Alex Exemple")],
    events: [
      {
        id: wedding,
        name: { en: "Wedding" },
        venue: {},
        starts_at: null,
        time_zone: null,
        published: true,
      },
    ],
    eligibility: [
      { guest_id: camille, event_id: wedding },
      { guest_id: alex, event_id: wedding },
    ],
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
      seatingPublished: true,
      seatingDate: "",
      weddingDay: false,
      defaultLanguage: "fr",
      coupleNames: "",
      weddingDate: "",
      weddingVenue: "",
      rsvpDeadline: "",
      songCutoff: "",
      mealOptions: [],
      songRequired: false,
      rsvpOpen: true,
      ...settings,
    },
    ...overrides,
  } as unknown as InvitationData;
}

function page(children: ReactNode) {
  return render(<QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Reply with the song promise", () => {
  const promise = /And I promise to dance if you play this song/;

  it("asks for a song only once a guest is marked as attending", () => {
    page(<GroupRsvp data={invitation()} locale="en" />);
    expect(screen.queryByText(promise)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reply — Alex Exemple" }));
    fireEvent.click(screen.getByRole("button", { name: "I won't attend — Alex Exemple" }));
    expect(screen.queryByText(promise)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "I will attend — Camille Exemple" }));
    expect(screen.getAllByText(promise)).toHaveLength(1);
  });

  it("searches as the guest types and saves the chosen track with its cover", async () => {
    calls.search.mockResolvedValue({
      available: true,
      error: "",
      results: [
        {
          id: "track1",
          title: "Dancing Queen",
          artist: "ABBA",
          album: "Arrival",
          url: "https://open.spotify.com/track/track1",
          cover: "https://i.scdn.co/image/cover",
        },
      ],
    });
    calls.details.mockResolvedValue({ saved: true });
    page(<GroupRsvp data={invitation()} locale="en" />);
    fireEvent.click(screen.getByRole("button", { name: "I will attend — Camille Exemple" }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "dancing" } });
    await waitFor(() => expect(calls.search).toHaveBeenCalledWith({ data: { query: "dancing" } }));
    fireEvent.click(await screen.findByRole("button", { name: "Add this song — Dancing Queen" }));
    await waitFor(() =>
      expect(calls.details).toHaveBeenCalledWith({
        data: {
          kind: "song",
          groupId: group,
          guestId: camille,
          title: "Dancing Queen",
          artist: "ABBA",
          trackUrl: "https://open.spotify.com/track/track1",
          trackId: "track1",
          coverUrl: "https://i.scdn.co/image/cover",
        },
      }),
    );
  });

  it("still accepts a typed song when the catalogue search is unavailable", async () => {
    calls.search.mockResolvedValue({ available: false, error: "", results: [] });
    calls.details.mockResolvedValue({ saved: true });
    page(<GroupRsvp data={invitation()} locale="en" />);
    fireEvent.click(screen.getByRole("button", { name: "I will attend — Camille Exemple" }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ya" } });
    fireEvent.change(await screen.findByLabelText("Title"), { target: { value: "Ya Rayah" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(calls.details).toHaveBeenCalledWith({
        data: { kind: "song", groupId: group, guestId: camille, title: "Ya Rayah", artist: "" },
      }),
    );
  });

  it("asks for an answer when nothing was chosen for anyone", async () => {
    page(<GroupRsvp data={invitation()} locale="en" />);
    fireEvent.click(screen.getByRole("button", { name: "Save our replies" }));
    expect(await screen.findByText("Choose yes or no for each event.")).toBeInTheDocument();
    expect(calls.response).not.toHaveBeenCalled();
  });

  it("saves every row that was answered with one button and leaves the others alone", async () => {
    calls.contact.mockResolvedValue(true);
    calls.response.mockResolvedValue({ conflict: false, current: { version: 1 } });
    page(<GroupRsvp data={invitation()} locale="en" />);
    fireEvent.click(screen.getByRole("button", { name: "I will attend — Camille Exemple" }));
    fireEvent.click(screen.getByRole("button", { name: "Save our replies" }));
    expect(await screen.findByText("Your reply has been saved.")).toBeInTheDocument();
    expect(calls.response).toHaveBeenCalledTimes(1);
    expect(calls.response.mock.calls[0]?.[0].data).toMatchObject({
      guestId: camille,
      attending: true,
    });
    expect(calls.contact).toHaveBeenCalledTimes(1);
  });

  it("asks for the dish in the card of someone coming, under its own row", () => {
    page(<GroupRsvp data={invitation({}, { mealOptions: ["Fish", "Vegetarian"] })} locale="en" />);
    const dish = (name: string) =>
      screen.queryByRole("combobox", { name: `Meal choice — ${name}` });
    // Nothing about the meal before the person says they come.
    expect(dish("Camille Exemple")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "I will attend — Camille Exemple" }));
    expect(dish("Camille Exemple")).toBeEnabled();
    expect(dish("Camille Exemple")).toHaveTextContent("Select a dish");
    expect(screen.getByText("Your meal")).toBeInTheDocument();
    // Someone not coming is not asked what they will eat.
    fireEvent.click(screen.getByRole("button", { name: "I won't attend — Camille Exemple" }));
    expect(dish("Camille Exemple")).toBeNull();
    expect(dish("Alex Exemple")).toBeNull();
  });

  it("opens the first person's card, and keeps the others on one line until asked", () => {
    page(<GroupRsvp data={invitation()} locale="en" />);
    // Camille, first of the group: her card is open, nothing chosen yet.
    for (const name of ["I will attend — Camille Exemple", "I won't attend — Camille Exemple"])
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
    // Alex: his name, where he stands, and one button.
    expect(screen.queryByRole("button", { name: /attend — Alex Exemple/ })).toBeNull();
    expect(screen.getAllByText("To be answered")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Reply — Alex Exemple" }));
    expect(screen.getByRole("button", { name: "I will attend — Alex Exemple" })).toBeEnabled();
    expect(screen.queryByText("To be answered")).toBeNull();
    expect(screen.queryByRole("button", { name: "Reply — Alex Exemple" })).toBeNull();
  });

  it("puts those who answered before those still to answer, each card open on its answer", () => {
    page(
      <GroupRsvp
        data={invitation({
          // Seen from the administration, nobody is signed in: only the answers order the cards.
          recipient: null,
          responses: [
            {
              id: "r1",
              guest_id: camille,
              event_id: wedding,
              attending: false,
              meal: "",
              version: 1,
            },
          ],
        })}
        locale="en"
      />,
    );
    // Alphabetically Alex comes first; having answered, Camille does.
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Camille Exemple",
      "Alex Exemple",
    ]);
    expect(
      screen.getByRole("button", { name: "I won't attend — Camille Exemple" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Reply — Alex Exemple" })).toBeInTheDocument();
  });

  it("keeps the name and the contact details behind their own lines", async () => {
    calls.contact.mockResolvedValue(true);
    calls.response.mockResolvedValue({ conflict: false, current: { version: 1 } });
    const lone = {
      id: camille,
      group_id: group,
      name: "Camille Exemple",
      is_plus_one: false,
      first_name: "Camille",
      last_name: "Exemple",
      email: "",
      whatsapp: "",
    };
    // Seen by someone whose own address is not this person's: nothing fills the address in.
    page(<GroupRsvp data={invitation({ guests: [lone], recipient: null })} locale="en" />);
    const first = () => screen.queryByRole("textbox", { name: "First name — Camille Exemple" });
    const mail = () => screen.queryByRole("textbox", { name: "Email address — Camille Exemple" });
    // The name is known: its fields wait behind "Edit the name".
    expect(first()).toBeNull();
    const rename = screen.getByRole("button", { name: "Edit the name — Camille Exemple" });
    fireEvent.click(rename);
    expect(first()).toHaveValue("Camille");
    fireEvent.click(rename);
    expect(first()).toBeNull();
    // Nothing is owed before an answer: the contact details wait behind their line.
    const fold = screen.getByRole("button", { name: "Contact details — Camille Exemple" });
    expect(fold).toHaveAttribute("aria-expanded", "false");
    expect(mail()).toBeNull();
    // Saying yes, with no address and no number yet, opens them.
    fireEvent.click(screen.getByRole("button", { name: "I will attend — Camille Exemple" }));
    expect(fold).toHaveAttribute("aria-expanded", "true");
    expect(mail()).toBeInTheDocument();
    fireEvent.click(fold);
    expect(mail()).toBeNull();
    // Saving without them says so and opens the fold again, instead of leaving the reason hidden.
    fireEvent.click(screen.getByRole("button", { name: "Save my reply" }));
    expect(
      await screen.findByText("An email or WhatsApp number is required for each person."),
    ).toBeInTheDocument();
    expect(fold).toHaveAttribute("aria-expanded", "true");
    expect(calls.response).not.toHaveBeenCalled();
    fireEvent.change(mail() as HTMLElement, { target: { value: "camille@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Save my reply" }));
    expect(await screen.findByText("Your reply has been saved.")).toBeInTheDocument();
    expect(calls.contact.mock.calls[0]?.[0].data).toMatchObject({
      firstName: "Camille",
      lastName: "Exemple",
      email: "camille@example.com",
    });
  });

  it("asks a guest for an address and a number for each person, and marks in red what is missing until it is given", async () => {
    calls.contact.mockResolvedValue(true);
    calls.response.mockResolvedValue({ conflict: false, current: { version: 1 } });
    const person = (id: string, name: string, email: string, whatsapp: string) => ({
      id,
      group_id: group,
      name,
      is_plus_one: false,
      first_name: name.split(" ")[0],
      last_name: "Exemple",
      email,
      whatsapp,
    });
    page(
      <GroupRsvp
        data={invitation({
          guests: [
            person(camille, "Camille Exemple", "camille@example.com", ""),
            person(alex, "Alex Exemple", "", ""),
          ],
        })}
        locale="en"
      />,
    );
    const mail = (name: string) => screen.getByRole("textbox", { name: `Email address — ${name}` });
    const phone = (name: string) => screen.getByRole("textbox", { name: `WhatsApp — ${name}` });
    // Before an answer nothing is owed: the details are folded, and not said to be required.
    const fold = screen.getByRole("button", { name: "Contact details — Camille Exemple" });
    expect(fold).toHaveAttribute("aria-expanded", "false");
    expect(fold).toHaveTextContent(/^Contact details$/);
    // Who comes is shown what is still to give, and that it is required.
    fireEvent.click(screen.getByRole("button", { name: "I will attend — Camille Exemple" }));
    expect(fold).toHaveAttribute("aria-expanded", "true");
    expect(fold).toHaveTextContent("Contact details · required");
    // Nothing is red before saving is tried.
    expect(screen.queryByText("Missing phone number")).toBeNull();
    expect(phone("Camille Exemple")).not.toHaveAttribute("aria-invalid", "true");
    fireEvent.click(fold);
    fireEvent.click(screen.getByRole("button", { name: "Reply — Alex Exemple" }));
    fireEvent.click(screen.getByRole("button", { name: "I will attend — Alex Exemple" }));
    fireEvent.click(screen.getByRole("button", { name: "Save our replies" }));
    // Nothing is saved for either; each card opens on what it lacks.
    await waitFor(() =>
      expect(
        screen.getAllByText("An email address and a phone number are required for each person."),
      ).toHaveLength(2),
    );
    expect(calls.contact).not.toHaveBeenCalled();
    expect(calls.response).not.toHaveBeenCalled();
    expect(fold).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByText("Missing phone number")).toHaveLength(2);
    expect(screen.getAllByText("Missing email")).toHaveLength(1);
    expect(mail("Camille Exemple")).not.toHaveAttribute("aria-invalid", "true");
    expect(phone("Camille Exemple")).toHaveAttribute("aria-invalid", "true");
    expect(phone("Camille Exemple")).toHaveAccessibleDescription("Missing phone number");
    expect(mail("Alex Exemple")).toHaveAttribute("aria-invalid", "true");
    // The first field to fill takes the focus.
    await waitFor(() => expect(phone("Camille Exemple")).toHaveFocus());

    // Filled, a field is no longer red; a number that is not one is said to be invalid.
    fireEvent.change(phone("Camille Exemple"), { target: { value: "12" } });
    expect(screen.getByText("Invalid phone number")).toBeInTheDocument();
    fireEvent.change(phone("Camille Exemple"), { target: { value: "07400 123456" } });
    expect(screen.getAllByText("Missing phone number")).toHaveLength(1);
    expect(screen.queryByText("Invalid phone number")).toBeNull();
    expect(phone("Camille Exemple")).not.toHaveAttribute("aria-invalid", "true");
    // The number's owner must agree: red until ticked, then the complaint goes away.
    expect(screen.getByText("Please confirm the number owner’s consent.")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("checkbox", { name: /I confirm that the owner/ })[0]!);
    expect(screen.queryByText("Please confirm the number owner’s consent.")).toBeNull();
    expect(
      screen.getAllByText("An email address and a phone number are required for each person."),
    ).toHaveLength(1);

    fireEvent.change(mail("Alex Exemple"), { target: { value: "alex(at)example" } });
    expect(screen.getByText("Invalid email address")).toBeInTheDocument();
    fireEvent.change(mail("Alex Exemple"), { target: { value: "alex@example.com" } });
    fireEvent.change(phone("Alex Exemple"), { target: { value: "+33 6 98 76 54 32" } });
    fireEvent.click(screen.getAllByRole("checkbox", { name: /I confirm that the owner/ })[1]!);
    expect(screen.queryByText(/Missing|Invalid/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save our replies" }));
    expect(await screen.findByText("Your reply has been saved.")).toBeInTheDocument();
    expect(calls.contact.mock.calls.map((call) => call[0].data)).toEqual([
      expect.objectContaining({
        guestId: camille,
        email: "camille@example.com",
        // Typed without its country code: it takes the calling code shown beside it.
        whatsapp: "+447400 123456",
        consent: true,
      }),
      expect.objectContaining({
        guestId: alex,
        email: "alex@example.com",
        whatsapp: "+33 6 98 76 54 32",
        consent: true,
      }),
    ]);
    expect(calls.response).toHaveBeenCalledTimes(2);
  });

  it("asks nothing of a guest who is not coming, and only checks what they choose to give", async () => {
    calls.contact.mockResolvedValue(true);
    calls.response.mockResolvedValue({ conflict: false, current: { version: 1 } });
    // Someone the reader is not: nothing fills their address in.
    const lone = {
      id: alex,
      group_id: group,
      name: "Alex Exemple",
      is_plus_one: false,
      first_name: "Alex",
      last_name: "Exemple",
      email: "",
      whatsapp: "",
    };
    const view = page(<GroupRsvp data={invitation({ guests: [lone] })} locale="en" />);
    const fold = () => screen.getByRole("button", { name: "Contact details — Alex Exemple" });
    fireEvent.click(screen.getByRole("button", { name: "I won't attend — Alex Exemple" }));
    // Declining opens nothing and requires nothing.
    expect(fold()).toHaveAttribute("aria-expanded", "false");
    expect(fold()).toHaveTextContent(/^Contact details$/);
    fireEvent.click(screen.getByRole("button", { name: "Save my reply" }));
    expect(await screen.findByText("Your reply has been saved.")).toBeInTheDocument();
    // Nothing was given: no contact details are saved, only the answer.
    expect(calls.contact).not.toHaveBeenCalled();
    expect(calls.response).toHaveBeenCalledExactlyOnceWith({
      data: expect.objectContaining({ guestId: alex, attending: false }),
    });
    expect(screen.queryByText(/Missing|Invalid|required/)).toBeNull();
    view.unmount();

    // Changing their mind to "yes" asks for both, as for anyone who comes.
    calls.response.mockClear();
    page(<GroupRsvp data={invitation({ guests: [lone] })} locale="en" />);
    fireEvent.click(screen.getByRole("button", { name: "I won't attend — Alex Exemple" }));
    // An address given all the same is checked, and saved when it is right.
    fireEvent.click(fold());
    const mail = screen.getByRole("textbox", { name: "Email address — Alex Exemple" });
    fireEvent.change(mail, { target: { value: "alex(at)example" } });
    fireEvent.click(screen.getByRole("button", { name: "Save my reply" }));
    expect(await screen.findByText("Invalid email address")).toBeInTheDocument();
    expect(screen.queryByText("Missing phone number")).toBeNull();
    expect(calls.response).not.toHaveBeenCalled();
    fireEvent.change(mail, { target: { value: "alex@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Save my reply" }));
    expect(await screen.findByText("Your reply has been saved.")).toBeInTheDocument();
    expect(calls.contact.mock.calls[0]?.[0].data).toMatchObject({
      email: "alex@example.com",
      whatsapp: "",
    });
    // Saying yes after all: the number becomes required.
    fireEvent.click(screen.getByRole("button", { name: "I will attend — Alex Exemple" }));
    expect(fold()).toHaveTextContent("Contact details · required");
    calls.response.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Save my reply" }));
    expect(await screen.findByText("Missing phone number")).toBeInTheDocument();
    expect(calls.response).not.toHaveBeenCalled();
  });

  it("saves nothing while a number given by someone who declines lacks its owner's agreement", async () => {
    calls.contact.mockResolvedValue(true);
    calls.response.mockResolvedValue({ conflict: false, current: { version: 1 } });
    const lone = {
      id: alex,
      group_id: group,
      name: "Alex Exemple",
      is_plus_one: false,
      first_name: "Alex",
      last_name: "Exemple",
      email: "",
      whatsapp: "",
    };
    page(<GroupRsvp data={invitation({ guests: [lone] })} locale="en" />);
    fireEvent.click(screen.getByRole("button", { name: "I won't attend — Alex Exemple" }));
    fireEvent.click(screen.getByRole("button", { name: "Contact details — Alex Exemple" }));
    fireEvent.change(screen.getByRole("textbox", { name: "WhatsApp — Alex Exemple" }), {
      target: { value: "+33 6 98 76 54 32" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save my reply" }));
    expect(
      (await screen.findAllByText("Please confirm the number owner’s consent.")).length,
    ).toBeGreaterThan(0);
    expect(calls.contact).not.toHaveBeenCalled();
    expect(calls.response).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: /I confirm that the owner/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save my reply" }));
    expect(await screen.findByText("Your reply has been saved.")).toBeInTheDocument();
    expect(calls.contact.mock.calls[0]?.[0].data).toMatchObject({
      email: "",
      whatsapp: "+33 6 98 76 54 32",
      consent: true,
    });
  });

  it("asks a guest who declines for one way to write to them when the database still requires it", async () => {
    calls.contact.mockResolvedValue(true);
    calls.response.mockRejectedValueOnce(new Error("E-mail ou WhatsApp requis."));
    calls.response.mockResolvedValue({ conflict: false, current: { version: 1 } });
    const lone = {
      id: alex,
      group_id: group,
      name: "Alex Exemple",
      is_plus_one: false,
      first_name: "Alex",
      last_name: "Exemple",
      email: "",
      whatsapp: "",
    };
    page(<GroupRsvp data={invitation({ guests: [lone] })} locale="en" />);
    fireEvent.click(screen.getByRole("button", { name: "I won't attend — Alex Exemple" }));
    fireEvent.click(screen.getByRole("button", { name: "Save my reply" }));
    // The refusal is said on the fields, in the reader's language: one of the two is enough.
    expect(
      await screen.findByText("An email or WhatsApp number is required for each person."),
    ).toBeInTheDocument();
    expect(screen.queryByText("E-mail ou WhatsApp requis.")).toBeNull();
    expect(screen.getByText("Missing email")).toBeInTheDocument();
    expect(screen.getByText("Missing phone number")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Email address — Alex Exemple" }), {
      target: { value: "alex@example.com" },
    });
    expect(screen.queryByText(/Missing/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save my reply" }));
    expect(await screen.findByText("Your reply has been saved.")).toBeInTheDocument();
    expect(calls.contact).toHaveBeenCalledOnce();
  });

  it("says replies open soon when no event is published for the group", () => {
    page(<GroupRsvp data={invitation({ events: [], eligibility: [] })} locale="en" />);
    expect(screen.getAllByText("Replies will open soon.")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /I will attend/ })).toBeNull();
  });

  it("says what the contact details are for where they are typed", () => {
    page(<GroupRsvp data={invitation()} locale="en" />);
    const reminder = () => screen.queryAllByText(/We'll send wedding updates only to/);
    // Camille gave an address: her contact details are folded, and the reminder with them.
    expect(reminder()).toHaveLength(0);
    expect(screen.getByText("Tell us which moments each of you will attend.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Contact details — Camille Exemple" }));
    expect(reminder()).toHaveLength(1);
    expect(screen.getByRole("textbox", { name: "Email address — Camille Exemple" })).toHaveValue(
      "camille@example.com",
    );
  });

  it("shows both values and lets the second recipient choose when answers clash", async () => {
    calls.contact.mockResolvedValue(true);
    calls.response.mockResolvedValue({
      conflict: true,
      current: { version: 4, attending: false, meal: "", dietary: "" },
    });
    page(<GroupRsvp data={invitation()} locale="en" />);
    fireEvent.click(screen.getByRole("button", { name: "I will attend — Camille Exemple" }));
    fireEvent.click(screen.getByRole("button", { name: "Save our replies" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Another recipient changed this reply.")).toBeInTheDocument();
    expect(within(dialog).getByText("Not attending")).toBeInTheDocument();
    expect(within(dialog).getByText("Attending")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep the saved reply" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(
      screen.getByRole("button", { name: "I won't attend — Camille Exemple" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(calls.response).toHaveBeenCalledTimes(1);
  });

  it("locks the reply once replies are closed", () => {
    page(<GroupRsvp data={invitation({}, { rsvpOpen: false })} locale="en" />);
    expect(screen.getByText("Replies are now closed.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I will attend — Camille Exemple" })).toBeDisabled();
    // A card that was never opened cannot be opened any more.
    expect(screen.getByText("To be answered")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reply — Alex Exemple" })).toBeNull();
  });
});

describe("A note for the couple", () => {
  it("saves the group's optional note with the reply button", async () => {
    calls.groupNote.mockResolvedValue({ saved: true });
    page(<GroupRsvp data={invitation()} locale="en" />);
    // The note waits behind one line, since most groups leave none.
    expect(screen.queryByLabelText("A note for the couple")).toBeNull();
    const fold = screen.getByRole("button", { name: "Leave a note for the couple (optional)" });
    expect(fold).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(fold);
    fireEvent.change(screen.getByLabelText("A note for the couple"), {
      target: { value: "  I will only be at the church.  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save our replies" }));
    await waitFor(() =>
      expect(calls.groupNote).toHaveBeenCalledExactlyOnceWith({
        data: { groupId: group, text: "I will only be at the church." },
      }),
    );
    expect(await screen.findByText("Your reply has been saved.")).toBeInTheDocument();
    expect(calls.response).not.toHaveBeenCalled();
  });

  it("shows the note already saved and does not send it again unchanged", async () => {
    page(<GroupRsvp data={invitation({ groupMessage: "See you there" })} locale="en" />);
    // A note already written is shown without a click.
    const note = screen.getByLabelText("A note for the couple");
    expect(note).toHaveValue("See you there");
    expect(note).toHaveAttribute("placeholder", "(Optional)");
    fireEvent.click(screen.getByRole("button", { name: "Save our replies" }));
    await screen.findByRole("status");
    expect(calls.groupNote).not.toHaveBeenCalled();
  });

  it("offers a dish only for the moments that have one", () => {
    const church = "30000000-0000-4000-8000-000000000002";
    const event = (id: string, name: string) => ({
      id,
      name: { en: name },
      venue: {},
      starts_at: null,
      time_zone: null,
      published: true,
    });
    page(
      <GroupRsvp
        data={invitation({
          events: [event(wedding, "Dinner"), event(church, "Church")],
          eligibility: [
            { guest_id: camille, event_id: wedding },
            { guest_id: camille, event_id: church },
            { guest_id: alex, event_id: wedding },
          ],
          noMealEvents: [church],
        })}
        locale="en"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "I will attend — Camille Exemple" }));
    // One dish to choose, for the dinner: the field needs no moment in its name.
    expect(screen.getAllByLabelText("Meal choice — Camille Exemple")).toHaveLength(1);
    expect(screen.queryByLabelText(/— Church — Camille Exemple/)).toBeNull();
  });
});

describe("Coming or not, then the whole programme or a part", () => {
  const church = "30000000-0000-4000-8000-000000000002";
  const party = "30000000-0000-4000-8000-000000000003";
  const event = (id: string, name: string) => ({
    id,
    name: { en: name },
    venue: {},
    starts_at: null,
    time_zone: null,
    published: true,
  });
  const three = {
    events: [event(church, "Church"), event(wedding, "Dinner"), event(party, "Party")],
    eligibility: [church, wedding, party].map((id) => ({ guest_id: camille, event_id: id })),
    guests: [
      {
        id: camille,
        group_id: group,
        name: "Camille Exemple",
        is_plus_one: false,
        first_name: "Camille",
        last_name: "Exemple",
        email: "camille@example.com",
        whatsapp: "+33612345678",
      },
    ],
  };
  const sent = () =>
    calls.response.mock.calls.map(
      ([input]) => [input.data.eventId, input.data.attending] as [string, boolean],
    );

  it("asks one question per person instead of one per moment", () => {
    page(<GroupRsvp data={invitation(three)} locale="en" />);
    expect(screen.getAllByRole("button", { name: /I will attend — / })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /I won't attend — / })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /The whole programme/ })).toBeNull();
  });

  it("saves no for every moment when the person is not coming", async () => {
    calls.contact.mockResolvedValue({});
    calls.response.mockResolvedValue({ version: 1 });
    page(<GroupRsvp data={invitation(three)} locale="en" />);
    fireEvent.click(screen.getByRole("button", { name: "I won't attend — Camille Exemple" }));
    expect(screen.queryByRole("button", { name: /The whole programme/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save my reply" }));
    await waitFor(() => expect(calls.response).toHaveBeenCalledTimes(3));
    expect(sent()).toEqual([
      [church, false],
      [wedding, false],
      [party, false],
    ]);
  });

  it("saves yes for the whole programme by default", async () => {
    calls.contact.mockResolvedValue({});
    calls.response.mockResolvedValue({ version: 1 });
    page(<GroupRsvp data={invitation(three)} locale="en" />);
    fireEvent.click(screen.getByRole("button", { name: "I will attend — Camille Exemple" }));
    expect(
      screen.getByRole("button", { name: "The whole programme — Camille Exemple" }),
    ).toHaveAttribute("aria-pressed", "true");
    // The whole programme names its moments on one line; there is nothing to tick.
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(
      screen.getByRole("group", { name: "The programme — Camille Exemple" }),
    ).toHaveTextContent("Church · Dinner · Party");
    expect(screen.getByText("Which moments?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save my reply" }));
    await waitFor(() => expect(calls.response).toHaveBeenCalledTimes(3));
    expect(sent().every(([, attending]) => attending)).toBe(true);
  });

  it("saves only the moments ticked when the person comes for a part", async () => {
    calls.contact.mockResolvedValue({});
    calls.response.mockResolvedValue({ version: 1 });
    page(<GroupRsvp data={invitation(three)} locale="en" />);
    fireEvent.click(screen.getByRole("button", { name: "I will attend — Camille Exemple" }));
    // "Only a part" puts a box before each moment, all ticked to start with.
    fireEvent.click(screen.getByRole("button", { name: "Only a part — Camille Exemple" }));
    expect(screen.getByRole("button", { name: "Only a part — Camille Exemple" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    for (const box of screen.getAllByRole("checkbox")) expect(box).toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "Dinner — Camille Exemple" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Party — Camille Exemple" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Church — Camille Exemple" }));
    // Nothing ticked any more: the reply is not sent.
    fireEvent.click(screen.getByRole("button", { name: "Save my reply" }));
    expect(
      await screen.findByText("Tick at least one moment of the programme."),
    ).toBeInTheDocument();
    expect(calls.response).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Church — Camille Exemple" }));
    fireEvent.click(screen.getByRole("button", { name: "Save my reply" }));
    await waitFor(() => expect(calls.response).toHaveBeenCalledTimes(3));
    expect(sent()).toEqual([
      [church, true],
      [wedding, false],
      [party, false],
    ]);
  });

  it("offers the song promise only to someone coming to the dancing", () => {
    page(<GroupRsvp data={invitation({ ...three, songEvents: [party] })} locale="en" />);
    const promise = () => screen.queryByText("And I promise to dance if you play this song…");
    expect(promise()).toBeNull();
    // Coming to the whole programme includes the dancing.
    fireEvent.click(screen.getByRole("button", { name: "I will attend — Camille Exemple" }));
    expect(promise()).toBeInTheDocument();
    // "Only a part" starts from everything ticked: the dancing is still in.
    fireEvent.click(screen.getByRole("button", { name: "Only a part — Camille Exemple" }));
    expect(promise()).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Church — Camille Exemple" }));
    expect(promise()).toBeInTheDocument();
    // Without the dance party, no promise; with it again, the promise is back.
    fireEvent.click(screen.getByRole("checkbox", { name: "Party — Camille Exemple" }));
    expect(promise()).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Party — Camille Exemple" }));
    expect(promise()).toBeInTheDocument();
    // Back to the whole programme, the boxes give way to the names of every moment.
    fireEvent.click(screen.getByRole("checkbox", { name: "Party — Camille Exemple" }));
    expect(promise()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "The whole programme — Camille Exemple" }));
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(promise()).toBeInTheDocument();
  });

  it("asks for allergies once per person and keeps them with every meal attended", async () => {
    calls.contact.mockResolvedValue({});
    calls.response.mockResolvedValue({ version: 1 });
    // The church asks for a reply without a dish.
    page(<GroupRsvp data={invitation({ ...three, noMealEvents: [church] })} locale="en" />);
    const needs = () => screen.queryAllByRole("textbox", { name: /Allergies and dietary/ });
    expect(needs()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "I will attend — Camille Exemple" }));
    expect(needs()).toHaveLength(1);
    // Ticking and unticking moments neither adds nor removes a line.
    fireEvent.click(screen.getByRole("button", { name: "Only a part — Camille Exemple" }));
    expect(needs()).toHaveLength(1);
    fireEvent.click(screen.getByRole("checkbox", { name: "Party — Camille Exemple" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Church — Camille Exemple" }));
    expect(needs()).toHaveLength(1);
    fireEvent.click(screen.getByRole("checkbox", { name: "Church — Camille Exemple" }));
    expect(needs()).toHaveLength(1);
    fireEvent.change(needs()[0] as HTMLElement, { target: { value: "No nuts" } });
    fireEvent.click(screen.getByRole("button", { name: "Save my reply" }));
    await waitFor(() => expect(calls.response).toHaveBeenCalledTimes(3));
    expect(
      calls.response.mock.calls.map(([input]) => [
        input.data.eventId,
        input.data.attending,
        input.data.dietary,
      ]),
    ).toEqual([
      // The church is attended, but no dish is served there: the allergies stay with the dinner.
      [church, true, ""],
      [wedding, true, "No nuts"],
      [party, false, ""],
    ]);
  });

  it("shows a saved reply as a summary, with a button to change it", async () => {
    const reply = (eventId: string, attending: boolean) => ({
      id: `r-${eventId}`,
      guest_id: camille,
      event_id: eventId,
      group_id: group,
      attending,
      meal: "",
      dietary: "",
      version: 1,
    });
    page(
      <GroupRsvp
        data={invitation({
          ...three,
          responses: [reply(church, true), reply(wedding, false), reply(party, true)],
          groupMessage: "Only at the church",
        })}
        locale="en"
      />,
    );
    expect(screen.queryByRole("button", { name: "Save my reply" })).toBeNull();
    expect(screen.getByText(/Attending · Church, Party/)).toBeInTheDocument();
    expect(screen.getByText("Only at the church")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Change my reply" }));
    // The form opens on what was saved: coming, for a part, with the two moments ticked.
    expect(screen.getByRole("button", { name: "Only a part — Camille Exemple" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("checkbox", { name: "Church — Camille Exemple" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Dinner — Camille Exemple" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Save my reply" })).toBeInTheDocument();
  });

  it("does not offer to change a reply once replies are closed", () => {
    page(
      <GroupRsvp
        data={invitation(
          {
            responses: [
              { id: "r1", guest_id: camille, event_id: wedding, attending: true, meal: "" },
              { id: "r2", guest_id: alex, event_id: wedding, attending: false, meal: "" },
            ],
          },
          { rsvpOpen: false },
        )}
        locale="en"
      />,
    );
    expect(screen.getByText("Not attending")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change my reply" })).toBeNull();
  });
});

describe("Find my table", () => {
  const tables = [
    { id: "t1", name: "Cèdre", capacity: 8, x: 20, y: 30 },
    { id: "t2", name: "Olivier", capacity: 8, x: 70, y: 60 },
    { id: "t3", name: "Jasmin", capacity: 8, x: 45, y: 80 },
  ];
  const seats = [
    { id: "s1", table_id: "t1", guest_id: camille, guest_name: "Camille Exemple", group_id: group },
    { id: "s2", table_id: "t2", guest_id: alex, guest_name: "Alex Exemple", group_id: group },
    {
      id: "s3",
      table_id: "t3",
      guest_id: "other",
      guest_name: "Sami Autre",
      group_id: "other-group",
    },
  ];

  it("shows the venue's picture and the administrators' table size once the seating is published", () => {
    const { container } = page(
      <Seating
        data={invitation(
          { tables, seats },
          {
            seatingPlan: {
              imageUrl: "https://files.example/plan.png",
              ratio: 1.5,
              tableScale: 0.6,
              spots: { t3: { x: 44.5, y: 81.5 } },
            },
          },
        )}
        locale="en"
      />,
    );
    expect(container.querySelector("img.floor-plan-art")).toHaveAttribute(
      "src",
      "https://files.example/plan.png",
    );
    const plan = container.querySelector<HTMLElement>(".floor-plan");
    expect(plan?.style.getPropertyValue("--floor-ratio")).toBe("1.5");
    expect(plan?.style.getPropertyValue("--floor-scale")).toBe("0.6");
    expect(container.querySelector("#plan-t3")).toHaveStyle({ left: "44.5%", top: "81.5%" });
    // Guests zoom with the same buttons, in their language.
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(plan?.style.getPropertyValue("--floor-zoom")).toBe("1.3");
    fireEvent.click(screen.getByRole("button", { name: "See the whole plan" }));
    expect(plan?.style.getPropertyValue("--floor-zoom")).toBe("1");
  });

  it("still draws a plan saved on the device before the venue's picture existed", () => {
    const data = invitation({ tables, seats });
    // The older saved form has no plan in its settings at all.
    const { container } = page(<Seating data={data} locale="en" />);
    expect(container.querySelector(".floor-plan")).toHaveAttribute("data-venue", "false");
    expect(container.querySelectorAll(".floor-table")).toHaveLength(3);
  });

  it("draws one dot per place and colours the places of the viewing group", () => {
    const { container } = page(
      <Seating
        data={invitation({ tables, seats }, { seatPositions: { [camille]: 3 } })}
        locale="en"
      />,
    );
    const own = [...container.querySelectorAll('.floor-table[data-own="true"]')];
    expect(own.map((table) => table.id)).toEqual(["plan-t1", "plan-t2"]);
    expect(container.querySelector("#plan-t3")).toHaveAttribute("data-own", "false");
    // Eight places around each of the three tables.
    expect(container.querySelectorAll(".floor-plan .floor-seat")).toHaveLength(24);
    const places = [...container.querySelectorAll("#plan-t1 .floor-seat")];
    // Camille sits on the place chosen for her, in the group's colour.
    expect(places.map((place) => place.getAttribute("data-state")).indexOf("own")).toBe(3);
    expect(places[3]).toHaveAccessibleName("Camille Exemple — Cèdre");
    expect(
      screen.getByRole("button", { name: "Sami Autre — Jasmin" }).getAttribute("data-state"),
    ).toBe("taken");
    expect(screen.getByRole("button", { name: "Free seat — Jasmin, seat 2" })).toHaveAttribute(
      "data-state",
      "free",
    );
    // The complete named plan stays readable as text.
    expect(screen.getByText("Sami Autre")).toBeInTheDocument();
  });

  it("names the person on any place that is pressed", () => {
    page(<Seating data={invitation({ tables, seats })} locale="en" />);
    fireEvent.click(screen.getByRole("button", { name: "Sami Autre — Jasmin" }));
    const detail = screen.getByRole("status");
    expect(within(detail).getAllByText("Sami Autre").length).toBeGreaterThan(0);
    expect(within(detail).getByText(/Jasmin/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Free seat — Jasmin, seat 3" }));
    expect(within(screen.getByRole("status")).getByText("Free seat")).toBeInTheDocument();
  });

  it("opens the names of a table when its centre is pressed", () => {
    page(<Seating data={invitation({ tables, seats })} locale="en" />);
    fireEvent.click(screen.getByRole("button", { name: "Jasmin, 1/8" }));
    expect(within(screen.getByRole("status")).getByText("Sami Autre")).toBeInTheDocument();
  });

  it("finds someone by name and points at their place", () => {
    const { container } = page(<Seating data={invitation({ tables, seats })} locale="en" />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search for a person or a table" }), {
      target: { value: "sami" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Sami Autre · Jasmin/ }));
    expect(container.querySelector('.floor-seat[data-found="true"]')).toHaveAccessibleName(
      "Sami Autre — Jasmin",
    );
    expect(container.querySelector(".floor-bubble")).toHaveTextContent("Sami Autre");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search for a person or a table" }), {
      target: { value: "zzz" },
    });
    expect(screen.getByText("Nobody matches this search.")).toBeInTheDocument();
  });

  it("says seating is not yet published instead of showing an empty page", () => {
    page(
      <Seating
        data={invitation(
          { tables, seats },
          { seatingPublished: false, seatingDate: "from 20 June" },
        )}
        locale="en"
      />,
    );
    expect(
      screen.getByText(/Seating will appear here once published\. from 20 June/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Sami Autre")).toBeNull();
  });
});

describe("Private postcard", () => {
  it("shows the couple's details only from the private settings", () => {
    page(
      <PrivatePostcard
        data={invitation(
          {},
          {
            coupleNames: "A & B",
            weddingDate: "2030-06-24",
            weddingVenue: "Somewhere",
            rsvpDeadline: "2030-03-01",
          },
        )}
        locale="en"
        onReply={() => {}}
        onFindTable={() => {}}
      />,
    );
    expect(screen.getByText("A & B")).toBeInTheDocument();
    expect(screen.getByText("Monday, 24 June 2030")).toBeInTheDocument();
    expect(screen.getByText("Somewhere")).toBeInTheDocument();
    expect(screen.getByText("Kindly RSVP by 1 March 2030.")).toBeInTheDocument();
  });

  it("makes Find my table the first action on the wedding day", () => {
    const find = vi.fn();
    page(
      <PrivatePostcard
        data={invitation({}, { weddingDay: true })}
        locale="en"
        onReply={() => {}}
        onFindTable={find}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Find my table" }));
    expect(find).toHaveBeenCalledOnce();
  });
});

describe("A memory together", () => {
  const memory = (id: string, path: string, caption: string) => ({
    id,
    group_id: group,
    uploader_id: "viewer",
    storage_path: path,
    caption,
    state: "awaiting",
    created_at: "2030-01-01T00:00:00Z",
    url: "https://files.example/" + id,
  });

  it("sends an anecdote and several photos in one go", async () => {
    calls.note.mockResolvedValue({ saved: true });
    calls.upload.mockResolvedValue({ saved: true });
    const { container } = page(<Memories data={invitation()} locale="en" />);
    fireEvent.change(screen.getByLabelText("Your memory or anecdote"), {
      target: { value: "That night in Beirut" },
    });
    const files = [
      new File(["a"], "one.jpg", { type: "image/jpeg" }),
      new File(["b"], "two.png", { type: "image/png" }),
    ];
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLElement, {
      target: { files },
    });
    expect(screen.getByText("one.jpg")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(await screen.findByText("Thank you, we have it.")).toBeInTheDocument();
    expect(calls.note).toHaveBeenCalledExactlyOnceWith({
      data: { groupId: group, text: "That night in Beirut" },
    });
    expect(calls.upload).toHaveBeenCalledTimes(2);
    expect(calls.upload.mock.calls.map((call) => call[0].data.type)).toEqual([
      "image/jpeg",
      "image/png",
    ]);
  });

  it("refuses a file that is not a photo", () => {
    const { container } = page(<Memories data={invitation()} locale="en" />);
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLElement, {
      target: { files: [new File(["x"], "notes.pdf", { type: "application/pdf" })] },
    });
    expect(screen.getByText("Choose a JPEG, PNG or WebP photo up to 15 MB.")).toBeInTheDocument();
    expect(screen.queryByText("notes.pdf")).toBeNull();
  });

  it("shows the group its own anecdotes and photos", () => {
    const photos = [
      memory("n1", "notes/" + group + "/n1.txt", "We met at the lake"),
      memory("p1", "photos/" + group + "/p1", ""),
    ];
    const { container } = page(<Memories data={invitation({ photos })} locale="en" />);
    expect(screen.getByText("We met at the lake")).toBeInTheDocument();
    expect(container.querySelectorAll(".memory-photo img")).toHaveLength(1);
    expect(screen.queryByText(/awaiting approval/i)).toBeNull();
  });
});
