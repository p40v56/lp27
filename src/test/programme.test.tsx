import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  defaultProgramme,
  formatMomentTime,
  readProgramme,
  replyLabel,
  translateReplyName,
  sortProgramme,
  validMomentImage,
} from "@/lib/programme";
import { parseRich, plainText, readEditor, writeRich } from "@/lib/rich-text";
import { ProgrammeTimeline } from "@/components/programme-timeline";
import { RichText } from "@/components/rich-text";
import { ProgrammeManager } from "@/components/admin-programme";
import type { ManagementData } from "@/lib/wedding.functions";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wedding.functions", () => ({ uploadProgrammeImage: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Programme settings", () => {
  it("proposes the five moments until a programme is saved", () => {
    expect(readProgramme({}).map((m) => m.time)).toEqual([
      "16:30",
      "18:30",
      "20:30",
      "22:30",
      "23:00",
    ]);
    expect(readProgramme({}).map((m) => m.title.fr)).toEqual([
      "Un grand OUI",
      "Cocktail",
      "Repas assis",
      "Tiramisu démonté",
      "Soirée dansante",
    ]);
  });

  it("keeps a saved programme as it is, even when it is empty", () => {
    expect(readProgramme({ programme: [] })).toEqual([]);
  });

  it("drops what it cannot trust from a saved programme", () => {
    const [moment, ...rest] = readProgramme({
      programme: [
        {
          id: "brunch",
          date: "2030-02-30",
          time: "25:00",
          title: { fr: "Brunch", de: "Brunch", en: "" },
          body: { fr: "À <b>demain</b>" },
          image: "https://example.com/picture.png",
          address: "  1 rue du Parc  ",
        },
        { id: "brunch", title: { fr: "Doublon" } },
        { id: "not valid!", title: { fr: "Refusé" } },
        "texte",
      ],
    });
    expect(rest).toEqual([]);
    expect(moment).toEqual({
      id: "brunch",
      date: "",
      time: "",
      title: { fr: "Brunch" },
      body: { fr: "À <b>demain</b>" },
      image: "",
      address: "1 rue du Parc",
      published: true,
      rsvp: false,
      replyName: {},
      meal: true,
      dance: false,
      calendar: false,
      eventId: "",
    });
  });

  it("accepts only the site's drawings or an imported file as picture", () => {
    expect(validMomentImage("")).toBe(true);
    expect(validMomentImage("art:church")).toBe(true);
    expect(validMomentImage("programme/123e4567-e89b-42d3-a456-426614174000")).toBe(true);
    expect(validMomentImage("art:unknown")).toBe(false);
    expect(validMomentImage("photos/group/secret")).toBe(false);
    expect(validMomentImage("programme/../photos/secret")).toBe(false);
  });

  it("orders moments by day and time, undated ones on the wedding day", () => {
    const moments = [
      { id: "late", date: "", time: "23:00" },
      { id: "brunch", date: "2030-06-25", time: "11:00" },
      { id: "untimed", date: "", time: "" },
      { id: "eve", date: "2030-06-23", time: "19:00" },
      { id: "early", date: "", time: "16:30" },
    ];
    expect(sortProgramme(moments, "2030-06-24").map((m) => m.id)).toEqual([
      "eve",
      "early",
      "late",
      "untimed",
      "brunch",
    ]);
  });

  it("writes the time as each language reads it", () => {
    expect(formatMomentTime("16:30", "fr")).toBe("16h30");
    expect(formatMomentTime("23:00", "fr")).toBe("23h");
    expect(formatMomentTime("16:30", "en")).toBe("4:30 pm");
    expect(formatMomentTime("00:00", "en")).toBe("12 am");
    expect(formatMomentTime("16:30", "ar")).toBe("16:30");
    expect(formatMomentTime("", "fr")).toBe("");
  });
});

describe("The name of a moment among the choices of the reply", () => {
  it("is its short name when one was given, its title otherwise", () => {
    const title = { fr: "Repas assis", en: "Seated dinner" };
    expect(replyLabel({ title, replyName: {} })).toEqual(title);
    expect(replyLabel({ title, replyName: { fr: "   " } })).toEqual(title);
  });

  it("is translated in the languages left empty when it is a usual word", () => {
    const title = {
      fr: "Un grand OUI",
      en: "A big YES",
      ar: "نعم كبيرة",
      "ar-Latn": "Na3am kbire",
    };
    expect(replyLabel({ title, replyName: { fr: "Église" } })).toEqual({
      fr: "Église",
      en: "Church",
      ar: "الكنيسة",
      "ar-Latn": "Knise",
    });
    // Whatever its capitals, accents, article or apostrophe, and from any language.
    expect(translateReplyName("  l’eglise ", "en")).toBe("Church");
    expect(translateReplyName("LA SOIRÉE", "en")).toBe("Party");
    expect(translateReplyName("Dinner", "fr")).toBe("Dîner");
    expect(translateReplyName("السهرة", "fr")).toBe("Soirée");
    expect(translateReplyName("Vin d'honneur", "en")).toBe("Drinks reception");
    expect(translateReplyName("", "en")).toBe("");
    // The four words of the couple's own example all have a translation.
    for (const word of ["Église", "Cocktail", "Repas", "Soirée"])
      for (const locale of ["en", "ar", "ar-Latn"] as const)
        expect(translateReplyName(word, locale)).not.toBe("");
  });

  it("keeps what was written for a language, and falls back on the title, then on the word", () => {
    const title = { fr: "Brunch du dimanche", en: "Sunday brunch" };
    // Written by hand: never replaced.
    expect(replyLabel({ title, replyName: { fr: "Repas", en: "Lunch & dinner" } }).en).toBe(
      "Lunch & dinner",
    );
    // Not a usual word: the moment's title in that language, and the word itself where there is none.
    expect(replyLabel({ title, replyName: { fr: "Lendemain" } })).toEqual({
      fr: "Lendemain",
      en: "Sunday brunch",
      ar: "Lendemain",
      "ar-Latn": "Lendemain",
    });
    // Typed in English only: French reads the translation too.
    expect(replyLabel({ title, replyName: { en: "Dinner" } }).fr).toBe("Dîner");
  });

  it("is read back from a saved programme, cut to its limit, and empty before it existed", () => {
    const [named, old] = readProgramme({
      programme: [
        { id: "diner", title: { fr: "Repas assis" }, replyName: { fr: "Repas", xx: "?", en: "" } },
        { id: "soiree", title: { fr: "Soirée dansante" }, replyName: { fr: "S".repeat(90) } },
      ],
    });
    expect(named?.replyName).toEqual({ fr: "Repas" });
    expect(old?.replyName.fr).toHaveLength(40);
    expect(readProgramme({ programme: [{ id: "a", title: { fr: "A" } }] })[0]?.replyName).toEqual(
      {},
    );
  });
});

describe("Formatted text", () => {
  it("reads bold, italic, underline and line breaks", () => {
    expect(parseRich("Un <b>grand <i>OUI</i></b>\n<u>ici</u>")).toEqual([
      { text: "Un ", bold: false, italic: false, underline: false },
      { text: "grand ", bold: true, italic: false, underline: false },
      { text: "OUI", bold: true, italic: true, underline: false },
      { text: "\n", bold: false, italic: false, underline: false },
      { text: "ici", bold: false, italic: false, underline: true },
    ]);
  });

  it("keeps any other tag as plain words, never as HTML", () => {
    const stored = 'Bonjour <script>alert(1)</script> <img src=x onerror="alert(2)"> &lt;b&gt;';
    const { container } = render(
      <p>
        <RichText value={stored} />
      </p>,
    );
    expect(container.querySelector("script, img, b, strong")).toBeNull();
    expect(container.textContent).toBe(
      'Bonjour <script>alert(1)</script> <img src=x onerror="alert(2)"> <b>',
    );
  });

  it("writes back what it read", () => {
    const stored = "A &amp; B &lt;3 <b><i>fort</i></b>\nsuite";
    expect(writeRich(parseRich(stored))).toBe(stored);
    expect(plainText(stored)).toBe("A & B <3 fort suite");
  });

  it("reads the editing box whatever the browser wrote in it", () => {
    const box = document.createElement("div");
    box.innerHTML =
      'Rendez-vous à <strong>l’église</strong> <span style="font-style: italic">ce soir</span>' +
      '<div><span style="font-weight: 700; text-decoration: underline">16h30</span> &lt;ici&gt;</div>' +
      "<div>fin<br></div><script>alert(1)</script>";
    expect(readEditor(box)).toBe(
      "Rendez-vous à <b>l’église</b> <i>ce soir</i>\n<b><u>16h30</u></b> &lt;ici&gt;\nfin",
    );
  });

  it("keeps the line breaks typed with the Enter key", () => {
    const box = document.createElement("div");
    box.append("Rendez-vous à l’église\npour ");
    const bold = document.createElement("b");
    bold.append("échanger\nnos vœux");
    box.append(bold, "\n");
    expect(readEditor(box)).toBe("Rendez-vous à l’église\npour <b>échanger\nnos vœux</b>");
  });
});

describe("Programme timeline", () => {
  const moments = defaultProgramme.map((m) => ({
    ...m,
    date: "2030-06-24",
    imageUrl: "",
    calendarStart: "",
  }));

  it("shows the title, the date and each moment with its time and drawing", () => {
    const { container } = render(
      <ProgrammeTimeline
        moments={moments}
        locale="fr"
        fallback="fr"
        heading="Le programme"
        directions="Itinéraire"
        calendar="Ajouter à mon calendrier"
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Le programme" })).toBeInTheDocument();
    expect(screen.getByText("24 juin 2030")).toBeInTheDocument();
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(5);
    expect(within(rows[0] as HTMLElement).getByText("16h30")).toBeInTheDocument();
    expect(
      within(rows[0] as HTMLElement).getByRole("heading", { name: "Un grand OUI" }),
    ).toBeInTheDocument();
    expect(within(rows[4] as HTMLElement).getByText("23h")).toBeInTheDocument();
    expect(rows.map((row) => row.getAttribute("data-side"))).toEqual([
      "start",
      "end",
      "start",
      "end",
      "start",
    ]);
    expect(container.querySelectorAll(".programme-art img")).toHaveLength(5);
    expect(container.textContent).not.toContain("❦");
  });

  it("shows formatted text, a directions link, and other languages", () => {
    const first = moments[0];
    if (!first) throw new Error("missing moment");
    render(
      <ProgrammeTimeline
        moments={[
          {
            ...first,
            body: { fr: "Rendez-vous à <b>l’église</b>\npour nos vœux." },
            address: "Église, 91750 Nainville",
          },
        ]}
        locale="en"
        fallback="fr"
        heading="The programme"
        directions="Directions"
        calendar="Add to my calendar"
      />,
    );
    expect(screen.getByText("4:30 pm")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "A big YES" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Directions — A big YES" })).toHaveAttribute(
      "href",
      expect.stringContaining("google.com/maps"),
    );
  });

  it("offers the calendar only on the moments where it was switched on", () => {
    const [first, second] = moments;
    if (!first || !second) throw new Error("missing moment");
    const saved: { text: string; type: string }[] = [];
    class TestBlob {
      constructor(parts: string[], options: { type: string }) {
        saved.push({ text: parts.join(""), type: options.type });
      }
    }
    vi.stubGlobal("Blob", TestBlob);
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(
      <ProgrammeTimeline
        moments={[
          {
            ...first,
            address: "Église Saint-Exemple, 91750 Nainville",
            calendarStart: "2030-06-24T14:30:00.000Z",
          },
          second,
        ]}
        locale="fr"
        fallback="fr"
        heading="Le programme"
        directions="Itinéraire"
        calendar="Ajouter à mon calendrier"
      />,
    );
    expect(screen.getAllByRole("button", { name: /Ajouter à mon calendrier/ })).toHaveLength(1);
    fireEvent.click(
      screen.getByRole("button", { name: "Ajouter à mon calendrier — Un grand OUI" }),
    );
    expect(saved[0]?.type).toBe("text/calendar");
    expect(saved[0]?.text).toContain("SUMMARY:Un grand OUI");
    expect(saved[0]?.text).toContain("DTSTART:20300624T143000Z");
    expect(saved[0]?.text).toContain("LOCATION:Église Saint-Exemple\\, 91750 Nainville");
    vi.unstubAllGlobals();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  it("names each day when the programme covers several", () => {
    const [first, second] = moments;
    if (!first || !second) throw new Error("missing moment");
    render(
      <ProgrammeTimeline
        moments={[first, { ...second, date: "2030-06-25" }]}
        locale="fr"
        fallback="fr"
        heading="Le programme"
        directions="Itinéraire"
        calendar="Ajouter à mon calendrier"
      />,
    );
    expect(screen.getByText("24 juin 2030")).toBeInTheDocument();
    expect(screen.getByText("25 juin 2030")).toBeInTheDocument();
  });

  it("marks where each moment stands in its row, for the line drawn side by side", () => {
    const draw = (count: number) => {
      const many = Array.from({ length: count }, (_, i) => ({
        ...(moments[i % moments.length] as (typeof moments)[number]),
        id: `m${i}`,
      }));
      const { container, unmount } = render(
        <ProgrammeTimeline
          moments={many}
          locale="fr"
          fallback="fr"
          heading="Le programme"
          directions="Itinéraire"
          calendar="Ajouter à mon calendrier"
        />,
      );
      const line = container.querySelector<HTMLElement>(".programme-line");
      const rows = [...container.querySelectorAll(".programme-moment")].map((li) =>
        li.getAttribute("data-row"),
      );
      const columns = line?.style.getPropertyValue("--programme-columns");
      unmount();
      return { columns, rows };
    };
    // The five moments of the day stand on one line.
    expect(draw(5)).toEqual({ columns: "5", rows: ["start", "middle", "middle", "middle", "end"] });
    expect(draw(1)).toEqual({ columns: "1", rows: ["only"] });
    // Past six, the programme is cut into rows of the same length: four then three, not six then one.
    expect(draw(7)).toEqual({
      columns: "4",
      rows: ["start", "middle", "middle", "end", "start", "middle", "end"],
    });
  });

  it("keeps the place of a day line under every moment only when several days are shown", () => {
    const [first, second, third] = moments;
    if (!first || !second || !third) throw new Error("missing moment");
    const props = {
      locale: "fr" as const,
      fallback: "fr" as const,
      heading: "Le programme",
      directions: "Itinéraire",
      calendar: "Ajouter à mon calendrier",
    };
    const one = render(<ProgrammeTimeline moments={[first, second]} {...props} />);
    expect(one.container.querySelectorAll(".programme-day")).toHaveLength(0);
    one.unmount();
    const { container } = render(
      <ProgrammeTimeline moments={[first, second, { ...third, date: "2030-06-25" }]} {...props} />,
    );
    const days = [...container.querySelectorAll(".programme-day")];
    expect(days.map((day) => day.getAttribute("data-empty"))).toEqual(["false", "true", "false"]);
    // The empty ones hold a place without being read out.
    expect(days[1]).toHaveAttribute("aria-hidden", "true");
    expect(days[1]?.textContent?.trim()).toBe("");
  });
});

describe("Programme editor for the administrators", () => {
  const data = { settings: { wedding_date: "2030-06-24" }, programmeImages: {}, events: [] };
  const management = data as unknown as ManagementData;

  it("lists the proposed moments and saves an added one in time order", async () => {
    const act = vi.fn().mockResolvedValue(true);
    vi.spyOn(crypto, "randomUUID").mockReturnValue("123e4567-e89b-42d3-a456-426614174000");
    render(<ProgrammeManager data={management} act={act} busy={false} />);
    const save = screen.getByRole("button", { name: "Enregistrer le programme" });
    expect(save).toBeDisabled();
    expect(screen.getByRole("button", { name: /Tiramisu démonté/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ajouter un moment" }));
    expect(save).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Chaque moment doit avoir un titre");
    fireEvent.change(screen.getByLabelText("Titre"), { target: { value: "Photo de groupe" } });
    fireEvent.change(screen.getByLabelText("Heure, à l’heure du lieu"), {
      target: { value: "17:45" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Coupes" }));
    expect(save).toBeEnabled();
    fireEvent.click(save);

    expect(act).toHaveBeenCalledTimes(1);
    const sent = act.mock.calls[0]?.[0] as { kind: string; moments: { id: string }[] };
    expect(sent.kind).toBe("programme");
    expect(sent.moments.map((m) => m.id)).toEqual([
      "ceremonie",
      "123e4567-e89b-42d3-a456-426614174000",
      "cocktail",
      "diner",
      "tiramisu",
      "soiree",
    ]);
    expect(sent.moments[1]).toEqual({
      id: "123e4567-e89b-42d3-a456-426614174000",
      date: "",
      time: "17:45",
      title: { fr: "Photo de groupe" },
      body: {},
      image: "art:toast",
      address: "",
      published: true,
      rsvp: false,
      replyName: {},
      meal: true,
      dance: false,
      calendar: false,
      eventId: "",
    });
  });

  it("removes a moment after confirmation", () => {
    const act = vi.fn().mockResolvedValue(true);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<ProgrammeManager data={management} act={act} busy={false} />);
    fireEvent.click(screen.getByRole("button", { name: /Cocktail/ }));
    fireEvent.click(screen.getByRole("button", { name: "Supprimer ce moment" }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le programme" }));
    const sent = act.mock.calls[0]?.[0] as { moments: { id: string }[] };
    expect(sent.moments.map((m) => m.id)).toEqual(["ceremonie", "diner", "tiramisu", "soiree"]);
  });

  it("lets the administrators offer the calendar on a moment", () => {
    const act = vi.fn().mockResolvedValue(true);
    render(<ProgrammeManager data={management} act={act} busy={false} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /Ajouter à mon calendrier/ }));
    // The preview shows the link straight away, on that moment only.
    expect(screen.getAllByRole("button", { name: /Ajouter à mon calendrier — / })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le programme" }));
    const sent = act.mock.calls[0]?.[0] as { moments: { id: string; calendar: boolean }[] };
    expect(sent.moments.filter((m) => m.calendar).map((m) => m.id)).toEqual(["ceremonie"]);
  });

  it("asks guests for a reply on a moment, with or without a dish", () => {
    const act = vi.fn().mockResolvedValue(true);
    render(<ProgrammeManager data={management} act={act} busy={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("Aucun moment ne demande de réponse");
    fireEvent.click(screen.getByRole("checkbox", { name: /Demander une réponse aux invités/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Avec le choix du plat/ }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le programme" }));
    const sent = act.mock.calls[0]?.[0] as {
      moments: { id: string; rsvp: boolean; meal: boolean; eventId: string }[];
    };
    expect(sent.moments.map((m) => [m.id, m.rsvp, m.meal])).toEqual([
      ["ceremonie", true, false],
      ["cocktail", false, true],
      ["diner", false, true],
      ["tiramisu", false, true],
      ["soiree", false, true],
    ]);
  });

  it("lets the administrators give a moment a short name for the reply", () => {
    const act = vi.fn().mockResolvedValue(true);
    render(<ProgrammeManager data={management} act={act} busy={false} />);
    // The name is asked only where a reply is.
    expect(screen.queryByLabelText("Nom de ce choix · Français")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /Demander une réponse aux invités/ }));
    const name = screen.getByLabelText("Nom de ce choix · Français");
    const english = screen.getByLabelText("Nom de ce choix · English");
    // Left empty, the title is what guests will tick, in each language.
    expect(name).toHaveAttribute("placeholder", "Un grand OUI");
    expect(english).toHaveAttribute("placeholder", "A big YES");
    fireEvent.change(name, { target: { value: "Église" } });
    // The other languages show at once what guests will read: the word, translated.
    expect(english).toHaveAttribute("placeholder", "Church");
    expect(screen.getByLabelText("Nom de ce choix · لبناني · arabe")).toHaveAttribute(
      "placeholder",
      "الكنيسة",
    );
    expect(english).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le programme" }));
    const sent = act.mock.calls[0]?.[0] as {
      moments: { id: string; rsvp: boolean; replyName: Record<string, string> }[];
    };
    expect(sent.moments.map((m) => [m.id, m.rsvp, m.replyName])).toEqual([
      ["ceremonie", true, { fr: "Église" }],
      ["cocktail", false, {}],
      ["diner", false, {}],
      ["tiramisu", false, {}],
      ["soiree", false, {}],
    ]);
  });

  it("takes over a reply event created before the programme, hidden from the timeline", () => {
    const act = vi.fn().mockResolvedValue(true);
    const eventId = "30000000-0000-4000-8000-000000000001";
    const withEvent = {
      ...data,
      events: [
        {
          id: eventId,
          name: { fr: "Mariage" },
          venue: { fr: "Château" },
          starts_at: "2030-06-24T14:30:00Z",
          time_zone: "Europe/Paris",
          published: true,
        },
        { id: "30000000-0000-4000-8000-000000000009", name: { fr: "Ancien" }, published: false },
      ],
    } as unknown as ManagementData;
    render(<ProgrammeManager data={withEvent} act={act} busy={false} />);
    expect(screen.getByRole("button", { name: /Mariage/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ancien/ })).toBeNull();
    // It is already a change to save: from then on the programme alone decides what is asked.
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le programme" }));
    const sent = act.mock.calls[0]?.[0] as { moments: Record<string, unknown>[] };
    expect(sent.moments).toHaveLength(6);
    expect(sent.moments.find((m) => m["eventId"] === eventId)).toMatchObject({
      id: `e-${eventId}`,
      date: "2030-06-24",
      time: "16:30",
      title: { fr: "Mariage" },
      address: "Château",
      published: false,
      rsvp: true,
      meal: true,
    });
  });
});
