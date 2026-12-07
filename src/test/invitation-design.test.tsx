import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  cardFontsLink,
  defaultInvitationDesign,
  fillCardText,
  listNames,
  readInvitationDesign,
  savedInvitationDesign,
  type CardBlock,
  type CardValues,
} from "@/lib/invitation-design";
import { InvitationCard } from "@/components/private-postcard";
import { InvitationDesignManager } from "@/components/admin-invitation-design";
import { SpotifyCheck } from "@/components/admin-spotify";
import type { ManagementData } from "@/lib/wedding.functions";

const calls = vi.hoisted(() => ({ upload: vi.fn(), spotify: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wedding.functions", () => ({ uploadInvitationArt: calls.upload }));
vi.mock("@/lib/spotify.functions", () => ({ checkSpotify: calls.spotify }));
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
  calls.upload.mockReset();
  calls.spotify.mockReset();
  document.head.querySelectorAll("link[data-card-fonts]").forEach((link) => link.remove());
});

const values: CardValues = {
  group: "Famille Exemple",
  people: ["Camille Exemple", "Alex Exemple", "Sam Exemple"],
  reader: "Alex Exemple",
  couple: "A & B",
  date: "Lundi 24 Juin 2030",
  venue: "Château Exemple",
  deadline: "30 décembre 2029",
};

describe("References in the card's texts", () => {
  it("puts each reader's own words in place of the references", () => {
    const fill = (text: string) => fillCardText(text, values, "fr");
    expect(fill("À l’attention de @Groupe")).toBe("À l’attention de Famille Exemple");
    expect(fill("Chers @Prenoms,")).toBe("Chers Camille, Alex et Sam,");
    expect(fill("@Noms")).toBe("Camille Exemple, Alex Exemple et Sam Exemple");
    expect(fill("Bonjour @Prenom (@Nom)")).toBe("Bonjour Alex (Alex Exemple)");
    expect(fill("@Nombre personnes · @Maries · @Date · @Lieu · avant le @DateLimite")).toBe(
      "3 personnes · A & B · Lundi 24 Juin 2030 · Château Exemple · avant le 30 décembre 2029",
    );
  });

  it("does not mind capitals or accents, and leaves other words after @ alone", () => {
    expect(fillCardText("@prénoms / @GROUPE / @datelimite", values, "fr")).toBe(
      "Camille, Alex et Sam / Famille Exemple / 30 décembre 2029",
    );
    expect(fillCardText("Écrivez à contact@exemple ou @Inconnu", values, "fr")).toBe(
      "Écrivez à contact@exemple ou @Inconnu",
    );
  });

  it("leaves out a whole line whose reference has nothing to show yet", () => {
    expect(fillCardText("Le @Date à @Lieu", { ...values, venue: "" }, "fr")).toBeNull();
    expect(fillCardText("Pour le mariage de", { ...values, couple: "" }, "fr")).toBe(
      "Pour le mariage de",
    );
  });

  it("lists names the way each language says them", () => {
    expect(listNames(["Camille"], "fr")).toBe("Camille");
    expect(listNames(["Camille", "Alex"], "fr")).toBe("Camille et Alex");
    expect(listNames(["Camille", "Alex", "Sam"], "en")).toBe("Camille, Alex and Sam");
    expect(listNames(["Camille", "Alex", "Sam"], "ar-Latn")).toBe("Camille, Alex w Sam");
    expect(listNames(["كميل", "ألكس", "سام"], "ar")).toBe("كميل، ألكس وسام");
    expect(listNames([], "fr")).toBe("");
  });
});

describe("A saved design", () => {
  it("is the original card when nothing was saved or nothing is usable", () => {
    const original = defaultInvitationDesign();
    expect(savedInvitationDesign({})).toEqual(original);
    expect(readInvitationDesign({ blocks: "n’importe quoi" })).toEqual(original);
    expect(readInvitationDesign({ blocks: [{ id: "!!", kind: "text" }] })).toEqual(original);
    expect(original.blocks.map((b) => b.kind)).toEqual([
      "image",
      "text",
      "text",
      "rule",
      "text",
      "text",
      "text",
      "text",
      "rule",
      "text",
      "button",
    ]);
  });

  it("keeps sizes within bounds and always has one illustration and one reply link", () => {
    const design = readInvitationDesign({
      blocks: [
        {
          id: "a",
          kind: "text",
          text: { fr: "Bonjour", de: "Hallo" },
          size: 900,
          font: "comic",
          space: -5,
        },
        { id: "a", kind: "text", text: { fr: "Doublon" } },
        { id: "b", kind: "button", visible: false, text: { fr: "Entrer" } },
        { id: "c", kind: "button", text: { fr: "Second lien" } },
      ],
    });
    expect(design.blocks.map((b) => [b.id, b.kind])).toEqual([
      ["illustration", "image"],
      ["a", "text"],
      ["b", "button"],
    ]);
    expect(design.blocks[1]).toMatchObject({
      text: { fr: "Bonjour" },
      size: 96,
      font: "display",
      space: 0,
      align: "center",
      visible: true,
    });
    // The way into the guest space can never be hidden.
    expect(design.blocks[2]).toMatchObject({ visible: true });
  });

  it("asks only for the fonts the site does not already load", () => {
    const original = defaultInvitationDesign();
    expect(cardFontsLink(original)).toBe("");
    const blocks = original.blocks.map((b): CardBlock =>
      b.id === "title" && b.kind === "text"
        ? { ...b, font: "cinzel" }
        : b.id === "couple" && b.kind === "text"
          ? { ...b, font: "parisienne" }
          : b,
    );
    expect(cardFontsLink({ blocks })).toBe(
      "https://fonts.googleapis.com/css2?family=Cinzel:wght@400;700&family=Parisienne&display=swap",
    );
  });
});

describe("The card drawn from its design", () => {
  const draw = (blocks: CardBlock[], extra: { weddingDay?: boolean; locale?: "fr" | "en" } = {}) =>
    render(
      <InvitationCard
        design={{ blocks }}
        values={values}
        locale={extra.locale ?? "fr"}
        imageUrl="https://files.example/chateau.webp"
        weddingDay={extra.weddingDay ?? false}
        onReply={vi.fn()}
      />,
    );

  it("shows the original card, in order, with the reader's words", () => {
    const { container } = draw(defaultInvitationDesign().blocks);
    expect([...container.querySelectorAll(".card-line")].map((line) => line.textContent)).toEqual([
      "À l’attention de Famille Exemple",
      "Réservez la date",
      "Pour le mariage de",
      "A & B",
      "Lundi 24 Juin 2030",
      "Château Exemple",
      "Merci de confirmer votre présence avant le 30 décembre 2029.",
    ]);
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "https://files.example/chateau.webp",
    );
    expect(screen.getByRole("button", { name: "Répondre à l’invitation" })).toBeInTheDocument();
  });

  it("applies each line's own look and place", () => {
    const blocks = defaultInvitationDesign().blocks.map((b): CardBlock =>
      b.id === "title" && b.kind === "text"
        ? { ...b, font: "cinzel", size: 40, align: "end", bold: true, color: "gold", space: 33 }
        : b,
    );
    const { container } = draw(blocks);
    const title = container.querySelector<HTMLElement>('[data-block="title"]');
    expect(title?.style.fontFamily).toContain("Cinzel");
    expect(title?.style.getPropertyValue("--card-size")).toBe("40");
    expect(title?.style.textAlign).toBe("end");
    expect(title?.style.fontWeight).toBe("700");
    expect(title?.style.marginTop).toBe("33px");
    expect(title?.style.textTransform).toBe("uppercase");
    // The extra font is asked for once, however many times the card is drawn.
    draw(blocks);
    expect(document.head.querySelectorAll("link[data-card-fonts]")).toHaveLength(1);
  });

  it("leaves hidden blocks out, and the deadline line once the wedding day has come", () => {
    const blocks = defaultInvitationDesign().blocks.map((b): CardBlock =>
      b.id === "venue" || b.id === "illustration" ? { ...b, visible: false } : b,
    );
    const { container } = draw(blocks, { weddingDay: true });
    const lines = [...container.querySelectorAll(".card-line")].map((line) => line.textContent);
    expect(lines).not.toContain("Château Exemple");
    expect(lines.some((line) => line?.includes("avant le"))).toBe(false);
    expect(container.querySelector("img")).toBeNull();
  });

  it("uses the reader's language, and French where a language was left empty", () => {
    const blocks = defaultInvitationDesign().blocks.map((b): CardBlock =>
      b.id === "title" && b.kind === "text" ? { ...b, text: { fr: "Notre grand jour" } } : b,
    );
    const { container } = draw(blocks, { locale: "en" });
    expect(container.querySelector('[data-block="greeting"]')?.textContent).toBe(
      "Dear Famille Exemple",
    );
    expect(container.querySelector('[data-block="title"]')?.textContent).toBe("Notre grand jour");
  });
});

describe("The card's design page", () => {
  const management = (settings: Record<string, unknown> = {}) =>
    ({
      settings: {
        couple_names: "A & B",
        wedding_date: "2030-06-24",
        wedding_venue: "Château Exemple",
        rsvp_deadline: "2029-12-30",
        ...settings,
      },
      postcardUrl: "",
      groups: [{ id: "g1", display_name: "Famille Exemple", preferred_language: "fr" }],
      guests: [
        { id: "p1", group_id: "g1", name: "Camille Exemple", is_plus_one: false },
        { id: "p2", group_id: "g1", name: "Alex Exemple", is_plus_one: false },
        { id: "p3", group_id: "g1", name: "", is_plus_one: true },
      ],
      recipients: [{ id: "r1", group_id: "g1", name: "Camille Exemple" }],
      slots: [],
    }) as unknown as ManagementData;
  const preview = () => screen.getByRole("complementary", { name: "Aperçu de la carte" });

  it("shows the card for a real group and updates it as the text is typed", () => {
    render(<InvitationDesignManager data={management()} act={vi.fn()} busy={false} />);
    expect(within(preview()).getByText("À l’attention de Famille Exemple")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enregistrer la carte" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "À l’attention de @Groupe" }));
    const french = screen.getByLabelText("Texte · Français");
    fireEvent.change(french, { target: { value: "Chers " } });
    // The reference goes where the cursor is, in the language being typed.
    fireEvent.select(french, { target: { selectionStart: 6, selectionEnd: 6 } });
    fireEvent.click(
      screen.getByRole("button", { name: "Insérer @Prenoms : les prénoms de tout le groupe" }),
    );
    expect(french).toHaveValue("Chers @Prenoms");
    // An additional guest without a name yet is not counted.
    expect(within(preview()).getByText("Chers Camille et Alex")).toBeInTheDocument();
    expect(screen.getByText("Modifications non enregistrées.")).toBeInTheDocument();
  });

  it("moves, hides, adds and removes blocks, then saves the whole design", async () => {
    const act = vi.fn().mockResolvedValue(true);
    render(<InvitationDesignManager data={management()} act={act} busy={false} />);
    const order = () =>
      [...preview().querySelectorAll("[data-block]")].map((el) => el.getAttribute("data-block"));
    expect(order().slice(0, 3)).toEqual(["greeting", "title", "rule-1"]);

    fireEvent.click(screen.getByRole("button", { name: "Descendre : À l’attention de @Groupe" }));
    expect(order().slice(0, 2)).toEqual(["title", "greeting"]);
    fireEvent.click(screen.getByRole("button", { name: "Masquer : Réservez la date" }));
    expect(order()).not.toContain("title");

    fireEvent.click(screen.getByRole("button", { name: "Ajouter un texte" }));
    fireEvent.change(screen.getByLabelText("Texte · Français"), {
      target: { value: "Nous serons @Nombre !" },
    });
    fireEvent.change(screen.getByLabelText("Taille (pixels)"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "À droite" }));
    const added = within(preview()).getByText("Nous serons 2 !");
    expect(added.style.getPropertyValue("--card-size")).toBe("96");
    expect(added.style.textAlign).toBe("end");

    fireEvent.click(screen.getByRole("button", { name: "Filet 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Retirer cet élément" }));

    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la carte" }));
    expect(await screen.findByText("Carte enregistrée.")).toBeInTheDocument();
    const sent = act.mock.calls[0]?.[0] as { kind: string; blocks: CardBlock[] };
    expect(sent.kind).toBe("invitationDesign");
    expect(sent.blocks.map((b) => b.kind)).toEqual([
      "image",
      ...Array<string>(7).fill("text"),
      "rule",
      "text",
      "button",
    ]);
    expect(sent.blocks.find((b) => b.id === "title")).toMatchObject({ visible: false });
    expect(
      sent.blocks.find((b) => b.kind === "text" && b.text.fr === "Nous serons @Nombre !"),
    ).toMatchObject({
      size: 96,
      align: "end",
    });
    expect(sent.blocks.slice(1, 4).map((b) => (b.kind === "text" ? b.text.fr : b.kind))).toEqual([
      // Added just under the block that was chosen then: the illustration.
      "Nous serons @Nombre !",
      "Réservez la date",
      "À l’attention de @Groupe",
    ]);
    // What is sent is exactly what the site reads back.
    expect(readInvitationDesign({ blocks: sent.blocks }).blocks).toEqual(sent.blocks);
  });

  it("keeps the reply link: it can be renamed, not hidden nor removed", () => {
    render(<InvitationDesignManager data={management()} act={vi.fn()} busy={false} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Lien de réponse : Répondre à l’invitation" }),
    );
    expect(screen.queryByRole("button", { name: "Retirer cet élément" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Masquer : Lien de réponse/ })).toBeNull();
    fireEvent.change(screen.getByLabelText("Texte · Français"), { target: { value: "Entrer" } });
    expect(within(preview()).getByRole("button", { name: "Entrer" })).toBeInTheDocument();
  });

  it("starts from the saved design and can go back to the original card", () => {
    const saved = {
      invitation_design: {
        blocks: [{ id: "seul", kind: "text", text: { fr: "Rien que pour @Prenom" }, size: 20 }],
      },
    };
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<InvitationDesignManager data={management(saved)} act={vi.fn()} busy={false} />);
    expect(within(preview()).getByText("Rien que pour Camille")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Revenir à la carte d’origine" }));
    expect(within(preview()).getByText("À l’attention de Famille Exemple")).toBeInTheDocument();
  });

  it("replaces the illustration and shows the new one at once", async () => {
    calls.upload.mockResolvedValue({ url: "https://files.example/nouvelle.webp" });
    render(<InvitationDesignManager data={management()} act={vi.fn()} busy={false} />);
    expect(screen.getByText(/Aucune illustration pour l’instant/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Illustration" }));
    const file = new File([new Uint8Array([137, 80, 78, 71])], "carte.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Fichier de l’illustration"), {
      target: { files: [file] },
    });
    expect(await screen.findByText(/Illustration remplacée/)).toBeInTheDocument();
    expect(calls.upload).toHaveBeenCalledExactlyOnceWith({
      data: { type: "image/png", base64: "iVBORw==" },
    });
    expect(preview().querySelector("img")?.getAttribute("src")).toBe(
      "https://files.example/nouvelle.webp",
    );
  });

  it("refuses a file that is not a picture without sending anything", () => {
    render(<InvitationDesignManager data={management()} act={vi.fn()} busy={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Illustration" }));
    fireEvent.change(screen.getByLabelText("Fichier de l’illustration"), {
      target: { files: [new File(["x"], "carte.pdf", { type: "application/pdf" })] },
    });
    expect(screen.getByText("Choisissez une image JPEG, PNG ou WebP.")).toBeInTheDocument();
    expect(calls.upload).not.toHaveBeenCalled();
  });
});

describe("Spotify check for administrators", () => {
  it("shows what Spotify answered, working or not", async () => {
    calls.spotify.mockResolvedValueOnce({
      state: "refused",
      detail: "Spotify refuse la recherche (403) : Active premium subscription required",
    });
    render(<SpotifyCheck />);
    fireEvent.click(screen.getByRole("button", { name: "Tester la recherche Spotify" }));
    expect(
      await screen.findByText(/Spotify refuse la recherche \(403\) : Active premium subscription/),
    ).toBeInTheDocument();
    calls.spotify.mockResolvedValueOnce({
      state: "ok",
      detail: "La recherche fonctionne : 10 titres trouvés pour « abba ».",
    });
    fireEvent.click(screen.getByRole("button", { name: "Tester la recherche Spotify" }));
    expect(await screen.findByText(/La recherche fonctionne : 10 titres/)).toBeInTheDocument();
  });
});
