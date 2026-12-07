import {
  BedDouble,
  Clock3,
  Crown,
  ExternalLink,
  Navigation,
  SquareParking,
  Sparkles,
} from "lucide-react";
import { RichText } from "./rich-text";
import { guestCopy } from "@/lib/guest-copy";
import { guestText, mapsUrl } from "@/lib/wedding-rules";
import type { LocalText } from "@/lib/programme";
import type { Place, Standing, Stay } from "@/lib/site-pages";
import { artUrl } from "@/lib/programme-art";
import type { WeddingLocale } from "@/lib/wedding-copy";
import dressCodeArt from "@/assets/dress-code.webp";

export type GuestTravel = {
  /** False until the administrators saved this page: the older free text stands in until then. */
  saved: boolean;
  intro: LocalText;
  places: (Place & { imageUrl: string })[];
  stays: (Stay & { imageUrl: string })[];
};
export type GuestDressCode = { body: LocalText; images: { image: string; url: string }[] };

/** The three levels of comfort a lodging can be given, each with its own mark. */
export const standingMarks: Record<Standing, { label: string; icon: typeof BedDouble }> = {
  standard: { label: "Standard", icon: BedDouble },
  elevated: { label: "Elevated", icon: Sparkles },
  luxe: { label: "Luxe", icon: Crown },
};

export function StandingBadge({ standing }: { standing: Standing }) {
  const { label, icon: Icon } = standingMarks[standing];
  return (
    <span className="standing-badge" data-standing={standing}>
      <Icon className="size-3.5" aria-hidden="true" />
      {label}
    </span>
  );
}

/** An imported photo, or one of the site's own drawings. */
function pictureOf(item: { image: string; imageUrl: string }) {
  return item.imageUrl || artUrl(item.image);
}

function hostname(website: string) {
  try {
    return new URL(website).hostname.replace(/^www\./, "");
  } catch {
    return website;
  }
}

/**
 * "Travel and stay": the places of the day, then where to sleep. Only what the
 * administrators filled in is shown; an empty field leaves no trace.
 */
export function TravelSection({
  travel,
  legacy,
  locale,
  fallback,
}: {
  travel: GuestTravel;
  /** The free text written before this page existed, shown until the page is saved once. */
  legacy: string;
  locale: WeddingLocale;
  fallback: WeddingLocale;
}) {
  const copy = guestCopy[locale];
  const text = (value: LocalText) => guestText(value, locale, fallback);
  const intro = text(travel.intro);
  return (
    <section id="travel" className="wedding-section scroll-mt-24">
      <h2 className="font-display text-4xl sm:text-5xl">{copy.travel}</h2>
      {intro ? (
        <p className="mt-5 max-w-3xl leading-7">
          <RichText value={intro} />
        </p>
      ) : (
        !travel.saved &&
        legacy && <p className="mt-5 max-w-3xl whitespace-pre-wrap leading-7">{legacy}</p>
      )}

      {travel.places.length > 0 && (
        <>
          <h3 className="mb-5 mt-10 font-display text-3xl">{copy.placesTitle}</h3>
          <div className="travel-places">
            {travel.places.map((place) => {
              const route = mapsUrl(place.address);
              return (
                <article key={place.id} className="travel-card">
                  {pictureOf(place) && (
                    <img
                      src={pictureOf(place)}
                      alt=""
                      loading="lazy"
                      className="travel-photo"
                      data-drawing={place.image.startsWith("art:")}
                    />
                  )}
                  <div className="travel-card-body">
                    <h4 className="font-display text-2xl">{text(place.name)}</h4>
                    {place.address && <p className="travel-address">{place.address}</p>}
                    <dl className="travel-facts">
                      {text(place.schedule) && (
                        <div>
                          <dt>
                            <Clock3 className="size-4" aria-hidden="true" />
                            {copy.schedule}
                          </dt>
                          <dd>{text(place.schedule)}</dd>
                        </div>
                      )}
                      {text(place.parking) && (
                        <div>
                          <dt>
                            <SquareParking className="size-4" aria-hidden="true" />
                            {copy.parking}
                          </dt>
                          <dd>{text(place.parking)}</dd>
                        </div>
                      )}
                    </dl>
                    {text(place.notes) && (
                      <p className="travel-notes">
                        <RichText value={text(place.notes)} />
                      </p>
                    )}
                    {route && (
                      <a
                        className="travel-link"
                        href={route}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${copy.directions} — ${text(place.name)}`}
                      >
                        <Navigation className="size-4" aria-hidden="true" />
                        {copy.directions}
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {travel.stays.length > 0 && (
        <>
          <h3 className="mb-5 mt-12 font-display text-3xl">{copy.staysTitle}</h3>
          <div className="travel-stays">
            {travel.stays.map((stay) => {
              const route = mapsUrl(stay.address);
              return (
                <article key={stay.id} className="travel-card">
                  {pictureOf(stay) && (
                    <img
                      src={pictureOf(stay)}
                      alt=""
                      loading="lazy"
                      className="travel-photo"
                      data-drawing={stay.image.startsWith("art:")}
                    />
                  )}
                  <div className="travel-card-body">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display text-2xl">{stay.name}</h4>
                      {stay.standing && <StandingBadge standing={stay.standing} />}
                    </div>
                    {stay.address && <p className="travel-address">{stay.address}</p>}
                    <dl className="travel-facts">
                      {stay.price && (
                        <div>
                          <dt>{copy.price}</dt>
                          <dd>{stay.price}</dd>
                        </div>
                      )}
                      {stay.rooms && (
                        <div>
                          <dt>{copy.rooms}</dt>
                          <dd>{stay.rooms}</dd>
                        </div>
                      )}
                    </dl>
                    {text(stay.notes) && (
                      <p className="travel-notes">
                        <RichText value={text(stay.notes)} />
                      </p>
                    )}
                    <div className="flex flex-wrap gap-x-5 gap-y-1">
                      {stay.website && (
                        <a
                          className="travel-link"
                          href={stay.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${copy.website} — ${stay.name}`}
                        >
                          <ExternalLink className="size-4" aria-hidden="true" />
                          {hostname(stay.website)}
                        </a>
                      )}
                      {route && (
                        <a
                          className="travel-link"
                          href={route}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${copy.directions} — ${stay.name}`}
                        >
                          <Navigation className="size-4" aria-hidden="true" />
                          {copy.directions}
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

/** The address of a dress code picture: the site's own drawing, or an imported one. */
export function dressImageUrl(image: { image: string; url: string }) {
  return image.image === "art:dresscode" ? dressCodeArt : image.url;
}

/** The dress code: the couple's words, then their illustrations underneath. */
export function DressCodeSection({
  dressCode,
  locale,
  fallback,
  headingLevel = "h2",
}: {
  dressCode: GuestDressCode;
  locale: WeddingLocale;
  fallback: WeddingLocale;
  headingLevel?: "h2" | "h3";
}) {
  const copy = guestCopy[locale];
  const Heading = headingLevel;
  const body = guestText(dressCode.body, locale, fallback);
  return (
    <section id="dresscode" className="wedding-section scroll-mt-24">
      <Heading className="font-display text-4xl sm:text-5xl">{copy.dressCode}</Heading>
      {body && (
        <p className="dress-text">
          <RichText value={body} />
        </p>
      )}
      {dressCode.images.map(
        (image) =>
          dressImageUrl(image) && (
            <img
              key={image.image}
              src={dressImageUrl(image)}
              alt=""
              loading="lazy"
              className="dress-art"
            />
          ),
      )}
    </section>
  );
}
