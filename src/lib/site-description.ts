// How the site presents itself from outside: the title of each page in the
// browser tab and in link previews, the sentence under it, and the thumbnail.
// Unlike everything else the administrators type, this is public by nature:
// whoever opens the site's address, or receives a link to it, sees it before
// signing in. It is kept apart from the private settings for that reason, and
// read by one function that returns nothing else.

export const sitePages = [
  "home",
  "link",
  "card",
  "itinerary",
  "replies",
  "dresscode",
  "travel",
  "playlist",
  "seating",
  "photos",
  "privacy",
  "infos",
] as const;
export type SitePage = (typeof sitePages)[number];

/** Each page as the administrators know it, with the title and sentence it has until they write their own. */
export const sitePageDefaults: Record<
  SitePage,
  { label: string; title: string; description: string }
> = {
  home: {
    label: "Accueil (l’adresse du site)",
    title: "Invitation privée | Le jardin",
    description: "Un jardin à partager. Accès privé sur invitation.",
  },
  link: {
    label: "Lien personnel reçu par un invité",
    title: "Une invitation pour vous | Invitation privée",
    description: "Un jardin à partager. Accès privé sur invitation.",
  },
  card: {
    label: "Faire-part et connexion",
    title: "Votre espace | Invitation privée",
    description: "Accès à votre invitation personnelle.",
  },
  itinerary: {
    label: "Le programme",
    title: "Le programme | Invitation privée",
    description: "Espace réservé aux personnes invitées.",
  },
  replies: {
    label: "Votre réponse (RSVP)",
    title: "Votre réponse | Invitation privée",
    description: "Espace réservé aux personnes invitées.",
  },
  dresscode: {
    label: "Dress code",
    title: "Dress code | Invitation privée",
    description: "Espace réservé aux personnes invitées.",
  },
  travel: {
    label: "Venir et séjourner",
    title: "Venir et séjourner | Invitation privée",
    description: "Espace réservé aux personnes invitées.",
  },
  playlist: {
    label: "Vos chansons",
    title: "Vos chansons | Invitation privée",
    description: "Espace réservé aux personnes invitées.",
  },
  seating: {
    label: "Trouver ma table",
    title: "Trouver ma table | Invitation privée",
    description: "Espace réservé aux personnes invitées.",
  },
  photos: {
    label: "Anecdote",
    title: "Anecdote | Invitation privée",
    description: "Espace réservé aux personnes invitées.",
  },
  privacy: {
    label: "Confidentialité",
    title: "Confidentialité | Invitation privée",
    description: "Notice privée à destination des personnes invitées.",
  },
  infos: {
    label: "Informations pratiques",
    title: "Informations pratiques | Invitation privée",
    description: "Informations réservées aux personnes invitées.",
  },
};

export const siteTitleLimit = 70;
export const siteDescriptionLimit = 200;
export const siteImageTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export type SiteImageType = (typeof siteImageTypes)[number];
/** The thumbnail's place in the private storage: one folder, a name nobody can guess. */
export const siteImagePath = /^site\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type SiteDescription = {
  /** The title typed for a page; a page left out keeps its usual title. */
  titles: Partial<Record<SitePage, string>>;
  /** One sentence for every page; empty, each page keeps its usual sentence. */
  description: string;
  /** Where the thumbnail is kept, or "" when the site has none of its own. */
  image: string;
  imageType: SiteImageType | "";
};

const oneLine = (value: unknown, limit: number) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, limit) : "";

/** Reads what was saved under "site_description": anything that is not understood is left out. */
export function readSiteDescription(values: unknown): SiteDescription {
  const all = values && typeof values === "object" ? (values as Record<string, unknown>) : {};
  const saved = all["site_description"];
  const raw = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
  const typed = raw["titles"] && typeof raw["titles"] === "object" ? raw["titles"] : {};
  const titles: SiteDescription["titles"] = {};
  for (const page of sitePages) {
    const title = oneLine((typed as Record<string, unknown>)[page], siteTitleLimit);
    if (title) titles[page] = title;
  }
  const image =
    typeof raw["image"] === "string" && siteImagePath.test(raw["image"]) ? raw["image"] : "";
  const type = siteImageTypes.find((kind) => kind === raw["imageType"]);
  return {
    titles,
    description: oneLine(raw["description"], siteDescriptionLimit),
    image: image && type ? image : "",
    imageType: image && type ? type : "",
  };
}

/**
 * The two other pictures anyone may fetch: the illustration of the e-mails and
 * the icon of the site (the small picture of a browser tab). Each has its own
 * folder in the private storage, its own setting and its own public address.
 */
export const publicPictures = {
  mail: { setting: "mail_image", route: "mail-image" },
  icon: { setting: "site_icon", route: "site-icon" },
} as const;
export type PublicPicture = keyof typeof publicPictures;

/** Where such a picture is kept, or "" when there is none. */
export type MailImage = { path: string; type: SiteImageType | "" };
const pictureId = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export const publicPicturePath = (which: PublicPicture) => new RegExp(`^${which}/${pictureId}$`);
export const mailImagePath = publicPicturePath("mail");

/** Reads what was saved for one of these pictures; anything that is not understood is no picture. */
export function readPublicPicture(values: unknown, which: PublicPicture): MailImage {
  const all = values && typeof values === "object" ? (values as Record<string, unknown>) : {};
  const saved = all[publicPictures[which].setting];
  const raw = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
  const path =
    typeof raw["path"] === "string" && publicPicturePath(which).test(raw["path"])
      ? raw["path"]
      : "";
  const type = siteImageTypes.find((kind) => kind === raw["type"]);
  return path && type ? { path, type } : { path: "", type: "" };
}

/** The address such a picture is served at; it changes with the picture. */
export const publicPictureUrl = (
  which: PublicPicture,
  image: Pick<MailImage, "path">,
  origin: string,
) =>
  image.path
    ? `${origin}/api/public/${publicPictures[which].route}?v=${image.path.slice(which.length + 1, which.length + 9)}`
    : "";

/** Reads what was saved under "mail_image". */
export const readMailImage = (values: unknown) => readPublicPicture(values, "mail");

/** The address the e-mails' illustration is served at: an e-mail shows it long after it was sent. */
export const mailImageUrl = (image: Pick<MailImage, "path">, origin: string) =>
  origin ? publicPictureUrl("mail", image, origin) : "";

/** What anyone may read of the site: a title and a sentence for each page, and the thumbnail's address. */
export type SiteInfo = {
  titles: Record<SitePage, string>;
  descriptions: Record<SitePage, string>;
  /** The full address of the thumbnail, or "" when the site has none of its own. */
  image: string;
  /** The address of the site's icon: the one chosen, else the thumbnail, else "". */
  icon: string;
};

/** The address the thumbnail is served at; it changes with the picture, so previews do not keep an old one. */
export const siteImageUrl = (description: Pick<SiteDescription, "image">, origin: string) =>
  description.image
    ? `${origin}/api/public/site-image?v=${description.image.slice("site/".length, "site/".length + 8)}`
    : "";

export function publicSite(
  description: SiteDescription,
  origin: string,
  icon: Pick<MailImage, "path"> = { path: "" },
): SiteInfo {
  const titles = {} as Record<SitePage, string>;
  const descriptions = {} as Record<SitePage, string>;
  for (const page of sitePages) {
    titles[page] = description.titles[page] || sitePageDefaults[page].title;
    descriptions[page] = description.description || sitePageDefaults[page].description;
  }
  const image = siteImageUrl(description, origin);
  return { titles, descriptions, image, icon: publicPictureUrl("icon", icon, origin) || image };
}

/**
 * The icon of the site, for the head of every page: the picture the
 * administrators chose (or the thumbnail), else the neutral icon that comes
 * with the site.
 */
export function siteIconLinks(site: Pick<SiteInfo, "icon">) {
  const href = site.icon || "/favicon.ico";
  return [
    { rel: "icon", href, ...(site.icon ? {} : { type: "image/x-icon" }) },
    { rel: "apple-touch-icon", href },
  ];
}

/** What the site says of itself when nothing was written, or when it cannot be read. */
export const defaultSite = publicSite(readSiteDescription(null), "");

/**
 * The tags of one page's head. The thumbnail is the site's own when it has
 * one; else the picture given for that page, if any. Search engines are told to
 * keep away, as before: the site is by invitation.
 */
export function siteHead(page: SitePage, site: SiteInfo, fallbackImage = "") {
  const title = site.titles[page];
  const description = site.descriptions[page];
  const image = site.image || fallbackImage;
  return [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    ...(image
      ? [
          { property: "og:image", content: image },
          { name: "twitter:image", content: image },
          { name: "twitter:card", content: "summary_large_image" },
        ]
      : [{ name: "twitter:card", content: "summary" }]),
    { name: "robots", content: "noindex, nofollow, noarchive" },
  ];
}

/** The title of one page of the guest space; "" for a page that has none of its own. */
export function spaceTitle(page: string, site: Pick<SiteInfo, "titles">) {
  const known = sitePages.find((name) => name === page);
  // Only the pages reached from the space's menu: the others have an address of their own.
  return known && !["home", "link", "card", "privacy", "infos"].includes(known)
    ? site.titles[known]
    : "";
}
