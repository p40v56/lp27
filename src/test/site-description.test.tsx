import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import {
  defaultSite,
  publicSite,
  readSiteDescription,
  siteHead,
  siteImageUrl,
  mailImageUrl,
  readMailImage,
  readPublicPicture,
  siteIconLinks,
  sitePageDefaults,
  sitePages,
  spaceTitle,
} from "@/lib/site-description";
import { handleSiteImage } from "@/lib/site-image";
import { markJobRun, readJobRun, whatsappHint } from "@/lib/sending";
import { SiteDescriptionSettings } from "@/components/admin-site";
import { ServiceStatus } from "@/components/admin-status";
import type { ManagementData } from "@/lib/wedding.functions";

const calls = vi.hoisted(() => ({ save: vi.fn(), scheduler: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wedding.functions", () => ({
  saveSiteDescription: calls.save,
  savePublicPicture: vi.fn(),
  schedulerStatus: calls.scheduler,
}));

const picture = "site/12345678-aaaa-4bbb-8ccc-1234567890ab";
function page(ui: ReactNode) {
  return render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
}
beforeEach(() => {
  calls.save.mockReset();
  calls.scheduler.mockReset();
  calls.scheduler.mockResolvedValue({ key: false, seenAt: null });
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:chosen" }));
});
afterEach(cleanup);

describe("What the site says of itself", () => {
  it("keeps each page's usual title and sentence until the administrators write their own", () => {
    expect(readSiteDescription(null)).toEqual({
      titles: {},
      description: "",
      image: "",
      imageType: "",
    });
    expect(defaultSite.image).toBe("");
    for (const name of sitePages) {
      expect(defaultSite.titles[name]).toBe(sitePageDefaults[name].title);
      expect(defaultSite.descriptions[name]).toBe(sitePageDefaults[name].description);
    }
    expect(defaultSite.titles.card).toBe("Votre espace | Invitation privée");
    expect(defaultSite.titles.home).toBe("Invitation privée | Le jardin");
  });

  it("reads what was saved, on one line, and nothing it does not understand", () => {
    const saved = readSiteDescription({
      site_description: {
        titles: {
          home: "  Notre\n mariage  ",
          replies: "Répondre",
          card: "",
          ailleurs: "x",
          travel: 12,
          photos: "p".repeat(90),
        },
        description: " Bienvenue \n chez nous ",
        image: picture,
        imageType: "image/webp",
        secret: "non",
      },
    });
    expect(saved).toEqual({
      titles: { home: "Notre mariage", replies: "Répondre", photos: "p".repeat(70) },
      description: "Bienvenue chez nous",
      image: picture,
      imageType: "image/webp",
    });
    // A picture kept anywhere else, or of an unknown kind, is no thumbnail.
    for (const wrong of [
      { image: "programme/12345678-aaaa-4bbb-8ccc-1234567890ab", imageType: "image/png" },
      { image: "site/../invitation/chateau.webp", imageType: "image/png" },
      { image: picture, imageType: "image/svg+xml" },
      { image: picture },
    ])
      expect(readSiteDescription({ site_description: wrong })).toMatchObject({
        image: "",
        imageType: "",
      });
  });

  it("gives everyone a title and a sentence for every page, and the thumbnail's full address", () => {
    const site = publicSite(
      readSiteDescription({
        site_description: {
          titles: { home: "Notre mariage" },
          description: "Bienvenue",
          image: picture,
          imageType: "image/png",
        },
      }),
      "https://site.example",
    );
    expect(site.titles.home).toBe("Notre mariage");
    expect(site.titles.replies).toBe("Votre réponse | Invitation privée");
    // One sentence written: it stands for every page.
    expect(new Set(Object.values(site.descriptions))).toEqual(new Set(["Bienvenue"]));
    expect(site.image).toBe("https://site.example/api/public/site-image?v=12345678");
    expect(Object.keys(site).sort()).toEqual(["descriptions", "icon", "image", "titles"]);
    // Without an icon of its own, the site takes its thumbnail as its icon.
    expect(site.icon).toBe(site.image);
    expect(siteImageUrl({ image: "" }, "https://site.example")).toBe("");
  });

  it("writes a page's head with the thumbnail when there is one, and keeps search engines away", () => {
    const tags = (image: string, fallback?: string) =>
      siteHead("card", { ...defaultSite, image }, fallback);
    expect(tags("")).toEqual([
      { title: "Votre espace | Invitation privée" },
      { name: "description", content: "Accès à votre invitation personnelle." },
      { property: "og:title", content: "Votre espace | Invitation privée" },
      { property: "og:description", content: "Accès à votre invitation personnelle." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow, noarchive" },
    ]);
    const own = "https://site.example/api/public/site-image?v=1";
    expect(tags(own, "/garden.png")).toContainEqual({ property: "og:image", content: own });
    expect(tags(own)).toContainEqual({ name: "twitter:card", content: "summary_large_image" });
    // Without a thumbnail of its own, a page shows the picture given for it, if any.
    expect(tags("", "/garden.png")).toContainEqual({
      property: "og:image",
      content: "/garden.png",
    });
    expect(tags("", "/garden.png")).toContainEqual({
      name: "twitter:image",
      content: "/garden.png",
    });
  });

  it("names each page of the guest space, and only those", () => {
    const site = publicSite(
      readSiteDescription({ site_description: { titles: { dresscode: "Comment s’habiller" } } }),
      "",
    );
    expect(spaceTitle("dresscode", site)).toBe("Comment s’habiller");
    expect(spaceTitle("itinerary", site)).toBe("Le programme | Invitation privée");
    for (const other of ["home", "card", "link", "privacy", "infos", "section-autre", ""])
      expect(spaceTitle(other, site)).toBe("");
  });
});

describe("The thumbnail as link previews ask for it", () => {
  const client = (values: unknown, file: { data: Blob | null; error: unknown }) => {
    const download = vi.fn().mockResolvedValue(file);
    const access = async () =>
      ({
        from: () => ({ select: () => ({ maybeSingle: async () => ({ data: { values } }) }) }),
        storage: { from: () => ({ download }) },
      }) as never;
    return { access, download };
  };

  it("serves the picture the administrators chose, with its kind", async () => {
    const { access, download } = client(
      { site_description: { image: picture, imageType: "image/png" } },
      { data: { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer } as Blob, error: null },
    );
    const answer = await handleSiteImage(access);
    expect(answer.status).toBe(200);
    expect(answer.headers.get("Content-Type")).toBe("image/png");
    expect(answer.headers.get("Cache-Control")).toBe("public, max-age=86400");
    expect([...new Uint8Array(await answer.arrayBuffer())]).toEqual([1, 2, 3]);
    expect(download).toHaveBeenCalledExactlyOnceWith(picture);
  });

  it("takes as its icon the picture chosen for it, else the thumbnail, else the neutral icon", async () => {
    const icon = "icon/abcdef12-aaaa-4bbb-8ccc-1234567890ab";
    const values = {
      site_description: { image: picture, imageType: "image/png" },
      site_icon: { path: icon, type: "image/png" },
    };
    const chosen = publicSite(
      readSiteDescription(values),
      "https://site.example",
      readPublicPicture(values, "icon"),
    );
    expect(chosen.icon).toBe("https://site.example/api/public/site-icon?v=abcdef12");
    expect(siteIconLinks(chosen)).toEqual([
      { rel: "icon", href: chosen.icon },
      { rel: "apple-touch-icon", href: chosen.icon },
    ]);
    // Nothing chosen at all: the icon that comes with the site, which names no one.
    expect(siteIconLinks(defaultSite)).toEqual([
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "apple-touch-icon", href: "/favicon.ico" },
    ]);
    // Served at its own address, and only from the icons' folder.
    const { access, download } = client(values, {
      data: { arrayBuffer: async () => new Uint8Array([7]).buffer } as Blob,
      error: null,
    });
    const answer = await handleSiteImage(access, "icon");
    expect(answer.status).toBe(200);
    expect(download).toHaveBeenCalledExactlyOnceWith(icon);
    expect(readPublicPicture({ site_icon: { path: picture, type: "image/png" } }, "icon")).toEqual({
      path: "",
      type: "",
    });
    expect(readPublicPicture({ mail_image: { path: icon, type: "image/png" } }, "mail")).toEqual({
      path: "",
      type: "",
    });
  });

  it("serves the illustration of the e-mails at its own address, and only that picture", async () => {
    const illustration = "mail/87654321-aaaa-4bbb-8ccc-1234567890ab";
    const values = {
      site_description: { image: picture, imageType: "image/png" },
      mail_image: { path: illustration, type: "image/webp" },
    };
    expect(readMailImage(values)).toEqual({ path: illustration, type: "image/webp" });
    expect(mailImageUrl(readMailImage(values), "https://site.example")).toBe(
      "https://site.example/api/public/mail-image?v=87654321",
    );
    // Its address says nothing of where it is kept, and there is none without a site address.
    expect(mailImageUrl(readMailImage(values), "")).toBe("");
    const { access, download } = client(values, {
      data: { arrayBuffer: async () => new Uint8Array([4, 5]).buffer } as Blob,
      error: null,
    });
    const answer = await handleSiteImage(access, "mail");
    expect(answer.status).toBe(200);
    expect(answer.headers.get("Content-Type")).toBe("image/webp");
    expect([...new Uint8Array(await answer.arrayBuffer())]).toEqual([4, 5]);
    expect(download).toHaveBeenCalledExactlyOnceWith(illustration);
    // A place that is not the e-mails' folder is no illustration: nothing is read.
    for (const wrong of [
      { path: picture, type: "image/png" },
      { path: "system/sends-job", type: "image/png" },
      { path: illustration, type: "text/html" },
      "mail/x",
    ]) {
      expect(readMailImage({ mail_image: wrong })).toEqual({ path: "", type: "" });
      const other = client({ mail_image: wrong }, { data: new Blob(["x"]), error: null });
      expect((await handleSiteImage(other.access, "mail")).status).toBe(404);
      expect(other.download).not.toHaveBeenCalled();
    }
  });

  it("answers that there is nothing when no thumbnail was chosen, or when it cannot be read", async () => {
    const none = client({}, { data: null, error: null });
    expect((await handleSiteImage(none.access)).status).toBe(404);
    expect(none.download).not.toHaveBeenCalled();
    // A place that is not the thumbnail's folder is never read.
    const elsewhere = client(
      { site_description: { image: "invitation/chateau.webp", imageType: "image/webp" } },
      { data: new Blob(["x"]), error: null },
    );
    expect((await handleSiteImage(elsewhere.access)).status).toBe(404);
    expect(elsewhere.download).not.toHaveBeenCalled();
    const lost = client(
      { site_description: { image: picture, imageType: "image/png" } },
      { data: null, error: { message: "absent" } },
    );
    expect((await handleSiteImage(lost.access)).status).toBe(404);
    // The storage answers with an error and something that is not the picture: still nothing.
    const refused = client(
      { site_description: { image: picture, imageType: "image/png" } },
      {
        data: { arrayBuffer: async () => new Uint8Array([9]).buffer } as Blob,
        error: { message: "refusé" },
      },
    );
    expect((await handleSiteImage(refused.access)).status).toBe(404);
    expect(
      (
        await handleSiteImage(async () => {
          throw new Error("base injoignable");
        })
      ).status,
    ).toBe(404);
  });
});

describe("Description of the site, in the settings", () => {
  const data = (site: Record<string, unknown> = {}) =>
    ({ settings: { site_description: site } }) as unknown as ManagementData;
  const all = (titles: Record<string, string> = {}) =>
    Object.fromEntries(sitePages.map((name) => [name, titles[name] ?? ""]));

  it("says that what is written is public, and shows each page's usual title as a hint", () => {
    page(<SiteDescriptionSettings data={data()} />);
    const panel = within(screen.getByRole("region", { name: "Description du site" }));
    expect(panel.getByText(/Tout ce qui est écrit ici est public/)).toBeInTheDocument();
    expect(panel.getByLabelText("Accueil (l’adresse du site)")).toHaveAttribute(
      "placeholder",
      "Invitation privée | Le jardin",
    );
    expect(panel.getByLabelText("Votre réponse (RSVP)")).toHaveValue("");
    expect(panel.getAllByRole("textbox")).toHaveLength(sitePages.length + 1);
    expect(panel.getByText("Aucune miniature propre au site.")).toBeInTheDocument();
    // Nothing changed: nothing to save.
    expect(
      panel.getByRole("button", { name: "Enregistrer la description du site" }),
    ).toBeDisabled();
  });

  it("saves the titles and the sentence, leaving the thumbnail as it is", async () => {
    calls.save.mockResolvedValue({});
    page(
      <SiteDescriptionSettings
        data={data({ titles: { card: "Faire-part" }, image: picture, imageType: "image/png" })}
      />,
    );
    expect(screen.getByLabelText("Faire-part et connexion")).toHaveValue("Faire-part");
    expect(screen.getByRole("img", { name: "Miniature actuelle du site" })).toHaveAttribute(
      "src",
      `${window.location.origin}/api/public/site-image?v=12345678`,
    );
    fireEvent.change(screen.getByLabelText("Accueil (l’adresse du site)"), {
      target: { value: " Notre mariage " },
    });
    fireEvent.change(screen.getByLabelText(/Phrase sous le titre/), {
      target: { value: "Bienvenue" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la description du site" }));
    expect(await screen.findByText(/Description du site enregistrée/)).toBeInTheDocument();
    expect(calls.save).toHaveBeenCalledExactlyOnceWith({
      data: {
        titles: all({ home: "Notre mariage", card: "Faire-part" }),
        description: "Bienvenue",
        image: "keep",
      },
    });
  });

  it("sends a picture chosen as the thumbnail, and refuses what is not a picture", async () => {
    calls.save.mockResolvedValue({});
    page(<SiteDescriptionSettings data={data()} />);
    const input = screen.getByLabelText("Choisir la miniature du site");
    fireEvent.change(input, {
      target: { files: [new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" })] },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Choisissez une image JPEG, PNG ou WebP.");
    expect(screen.queryByRole("img")).toBeNull();
    fireEvent.change(input, {
      target: { files: [new File([new Uint8Array([1, 2, 3])], "a.png", { type: "image/png" })] },
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("img", { name: "Miniature actuelle du site" })).toHaveAttribute(
      "src",
      "blob:chosen",
    );
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la description du site" }));
    await waitFor(() => expect(calls.save).toHaveBeenCalledOnce());
    expect(calls.save.mock.calls[0]?.[0].data).toEqual({
      titles: all(),
      description: "",
      image: { type: "image/png", base64: "AQID" },
    });
  });

  it("removes the thumbnail when asked, and says what the server refused", async () => {
    calls.save.mockRejectedValue(new Error("Image trop volumineuse : 5 Mo maximum."));
    page(<SiteDescriptionSettings data={data({ image: picture, imageType: "image/png" })} />);
    fireEvent.click(screen.getByRole("button", { name: "Retirer la miniature" }));
    expect(screen.getByText("La miniature sera retirée à l’enregistrement.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la description du site" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Image trop volumineuse : 5 Mo maximum.",
    );
    expect(calls.save.mock.calls[0]?.[0].data.image).toBe("remove");
  });
});

describe("Where every outside service stands", () => {
  const status = (settings: Record<string, unknown>, wired: Record<string, boolean> = {}) =>
    ({ settings, sendingStatus: wired }) as unknown as ManagementData;
  const lines = (group: string) =>
    within(screen.getByRole("region", { name: group }))
      .getAllByRole("listitem")
      .map((item) => item.textContent);

  it("says for each service what is done and what is still to do", () => {
    page(<ServiceStatus data={status({})} />);
    expect(screen.getByText("15 point(s) à voir")).toBeInTheDocument();
    expect(lines("E-mails")[0]).toBe(
      "À faire : Service d’e-mail pas relié au projet : connecteur Resend à ajouter dans Lovable",
    );
    expect(lines("WhatsApp : code de connexion par téléphone")).toEqual([
      "À faire : Aucun modèle des codes : à créer chez Meta (catégorie Authentification), puis à indiquer plus bas",
      "À faire : Aucun code de test n’est encore passé",
      "À faire : Code par téléphone non proposé : la connexion se fait par e-mail ou par mot de passe",
    ]);
    // The second step is asked by default: the one line that is done.
    expect(lines("Autres branchements")[2]).toBe(
      "Fait : Seconde vérification demandée aux administrateurs",
    );
  });

  it("follows the settings and what the project is wired to", () => {
    page(
      <ServiceStatus
        data={status(
          {
            sender_email: "mariage@site.example",
            sender_verified: true,
            sending_enabled: true,
            access_email_enabled: true,
            whatsapp_template: "message_des_maries",
            whatsapp_code_template: "lp27_code",
            admin_two_step: false,
          },
          { mail: true, whatsapp: true, job: true, spotify: true, mailTracking: false },
        )}
      />,
    );
    expect(lines("E-mails")).toEqual([
      "Fait : Service d’e-mail relié au projet",
      "Fait : Adresse d’expédition : mariage@site.example",
      "Fait : Adresse prouvée par un e-mail de test",
      "Fait : Envoi réel des e-mails activé",
      "Fait : Les invités peuvent recevoir un code de connexion par e-mail",
      "À faire : Suivi des e-mails absent : sans lui, « envoyé » ne devient jamais « reçu » (secret RESEND_WEBHOOK_SECRET)",
    ]);
    expect(lines("WhatsApp : messages")).toEqual([
      "Fait : Compte WhatsApp Business relié au projet",
      "Fait : Modèle des messages : message_des_maries",
      "À faire : Aucun message de test n’est encore passé : tant que Meta le refuse, rien ne part sur WhatsApp",
      "À faire : Envoi automatique désactivé : chaque message WhatsApp s’envoie à la main, pré-rempli",
    ]);
    expect(lines("WhatsApp : code de connexion par téléphone")[0]).toBe(
      "Fait : Modèle des codes : lp27_code",
    );
    expect(lines("Autres branchements")[2]).toBe(
      "À faire : Seconde vérification désactivée : le code ou le mot de passe suffit aux administrateurs",
    );
    // The scheduler's key is there, but it never came: one more point to see.
    expect(screen.getByText("7 point(s) à voir")).toBeInTheDocument();
  });

  it("believes the scheduler only once it has really called, and says when it stopped", async () => {
    const scheduler = () => lines("Autres branchements")[0];
    const wired = { job: true };
    // No key at all.
    const first = page(<ServiceStatus data={status({})} />);
    expect(scheduler()).toMatch(/^À faire : Envois programmés : clé du planificateur absente/);
    first.unmount();
    // The key is there and nothing ever called.
    calls.scheduler.mockResolvedValue({ key: true, seenAt: null });
    const second = page(<ServiceStatus data={status({}, wired)} />);
    await waitFor(() =>
      expect(scheduler()).toBe(
        "À faire : Envois programmés : la clé est présente mais le planificateur n’a jamais appelé le site ; le déclencheur est une tâche à créer dans Supabase (fichier lp27-supabase-3-envois-programmes.sql)",
      ),
    );
    second.unmount();
    // It called three minutes ago: done.
    calls.scheduler.mockResolvedValue({
      key: true,
      seenAt: new Date(Date.now() - 3 * 60_000).toISOString(),
    });
    const third = page(<ServiceStatus data={status({}, wired)} />);
    await waitFor(() =>
      expect(scheduler()).toMatch(
        /^Fait : Envois programmés : le planificateur appelle le site \(dernier passage le /,
      ),
    );
    third.unmount();
    // Its last call is two hours old: it stopped.
    calls.scheduler.mockResolvedValue({
      key: true,
      seenAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
    });
    page(<ServiceStatus data={status({}, wired)} />);
    await waitFor(() =>
      expect(scheduler()).toMatch(
        /^À faire : Envois programmés : le planificateur ne passe plus \(dernier passage le .*un message programmé ne partirait pas$/,
      ),
    );
  });

  it("notes each visit of the scheduler in a file of its own, and reads it back", async () => {
    const files = new Map<string, Blob>();
    const upload = vi.fn(async (path: string, body: Blob, options: unknown) => {
      files.set(path, body);
      return { data: { path }, error: null, options };
    });
    const client = {
      storage: {
        from: (bucket: string) => ({
          upload,
          download: async (path: string) =>
            bucket === "wedding-private" && files.has(path)
              ? { data: { text: async () => "2027-03-01T08:00:00.000Z\n" }, error: null }
              : { data: null, error: { message: "absent" } },
        }),
      },
    } as never;
    expect(await readJobRun(client)).toBeNull();
    await markJobRun(client, new Date("2027-03-01T08:00:00Z"));
    expect(upload).toHaveBeenCalledExactlyOnceWith("system/sends-job", expect.any(Blob), {
      upsert: true,
      contentType: "text/plain",
    });
    expect(await readJobRun(client)).toBe("2027-03-01T08:00:00.000Z");
    // A note that is no date, or a storage that fails, reads as "never"; noting never throws.
    const broken = {
      storage: {
        from: () => ({
          upload: async () => {
            throw new Error("stockage injoignable");
          },
          download: async () => ({ data: { text: async () => "bonjour" }, error: null }),
        }),
      },
    } as never;
    expect(await readJobRun(broken)).toBeNull();
    await expect(markJobRun(broken)).resolves.toBeUndefined();
    await expect(markJobRun({} as never)).resolves.toBeUndefined();
    expect(await readJobRun({} as never)).toBeNull();
  });

  it("adds what to do to the refusals it knows, and nothing to the others", () => {
    expect(whatsappHint(131037)).toMatch(/nom d’affichage du numéro n’est pas encore approuvé/);
    expect(whatsappHint(132001)).toMatch(/n’existe pas dans cette langue/);
    expect(whatsappHint(999999)).toBe("");
    expect(whatsappHint("131037")).toBe("");
    expect(whatsappHint(undefined)).toBe("");
  });
});
