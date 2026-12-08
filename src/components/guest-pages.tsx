import {
  ArrowUpRight,
  BedDouble,
  Car,
  Clock3,
  Info,
  MapPin,
  Navigation,
  SquareParking,
} from "lucide-react";
import { RichText } from "./rich-text";
import { guestCopy, type GuestCopy } from "@/lib/guest-copy";
import { guestText, mapsUrl, routeUrl } from "@/lib/wedding-rules";
import type { LocalText } from "@/lib/programme";
import { driveText, type Place, type Standing, type Stay } from "@/lib/site-pages";
import { artUrl } from "@/lib/programme-art";
import type { WeddingLocale } from "@/lib/wedding-copy";
import dressCodeArt from "@/assets/dress-code.webp";

export type GuestTravel = {
  /** False until the administrators saved this page: the older free text stands in until then. */
  saved: boolean;
  intro: LocalText;
  places: (Place & { imageUrl: string })[];
  /** drive: minutes by car to the place of the reception, 0 when not worked out. */
  stays: (Omit<Stay, "driveMinutes"> & { imageUrl: string; drive?: number })[];
  /** The place those drives lead to. */
  driveTo?: string;
  /** True when a drive shown was worked out by the OpenStreetMap services, which are then credited. */
  driveCredit?: boolean;
  /** The heading of the drive column, when the couple wrote their own. */
  driveLabel?: LocalText;
};
export type GuestDressCode = {
  tagline?: LocalText;
  note?: LocalText;
  her?: LocalText;
  him?: LocalText;
  body: LocalText;
  images: { image: string; url: string }[];
};

/** The three levels of comfort a lodging can be given, named in the reader's language. */
const standingNames: Record<Standing, keyof GuestCopy> = {
  standard: "standingStandard",
  elevated: "standingElevated",
  luxe: "standingLuxe",
};
export const standingLabel = (standing: Standing, locale: WeddingLocale = "fr") =>
  guestCopy[locale][standingNames[standing]];

export function StandingBadge({
  standing,
  locale = "fr",
}: {
  standing: Standing;
  locale?: WeddingLocale;
}) {
  return (
    <span className="standing-badge" data-standing={standing}>
      {standingLabel(standing, locale)}
    </span>
  );
}

/** An imported photo, or one of the site's own drawings. */
function pictureOf(item: { image: string; imageUrl: string }) {
  return item.imageUrl || artUrl(item.image);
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
  // Where the drives lead: named under the table, and the end of each "see the route" link.
  const arrival = travel.places.find((place) => place.id === travel.driveTo && place.address);
  const timed = !!arrival && travel.stays.some((stay) => (stay.drive ?? 0) > 0);
  const driveHeading = text(travel.driveLabel ?? {}) || copy.stayDrive;
  const dash = <span aria-hidden="true">—</span>;
  return (
    <section id="travel" className="wedding-section travel-page scroll-mt-24">
      <h2 className="travel-title font-display text-4xl sm:text-5xl">{copy.travel}</h2>
      <p className="travel-ornament" aria-hidden="true">
        <span />
        <Sprig />
        <span />
      </p>
      {intro ? (
        <p className="travel-intro">
          <RichText value={intro} />
        </p>
      ) : (
        !travel.saved && legacy && <p className="travel-intro whitespace-pre-wrap">{legacy}</p>
      )}

      {travel.places.length > 0 && (
        <>
          <h3 className="travel-heading">
            <MapPin aria-hidden="true" />
            {copy.placesTitle}
          </h3>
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
                    {text(place.label) && <p className="travel-kicker">{text(place.label)}</p>}
                    <h4 className="travel-name">{text(place.name)}</h4>
                    <ul className="travel-facts">
                      {text(place.schedule) && (
                        <li>
                          <Clock3 aria-hidden="true" />
                          <span>
                            <span className="sr-only">{copy.schedule} : </span>
                            {text(place.schedule)}
                          </span>
                        </li>
                      )}
                      {place.address && (
                        <li>
                          <MapPin aria-hidden="true" />
                          <span className="travel-address">{place.address}</span>
                        </li>
                      )}
                      {text(place.parking) && (
                        <li>
                          <SquareParking aria-hidden="true" />
                          <span>
                            <span className="sr-only">{copy.parking} : </span>
                            {text(place.parking)}
                          </span>
                        </li>
                      )}
                    </ul>
                    {text(place.notes) && (
                      <p className="travel-notes">
                        <RichText value={text(place.notes)} />
                      </p>
                    )}
                    {route && (
                      <a
                        className="travel-button"
                        href={route}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${copy.directions} — ${text(place.name)}`}
                      >
                        <Navigation aria-hidden="true" />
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
          <h3 className="travel-heading">
            <BedDouble aria-hidden="true" />
            {copy.staysTitle}
          </h3>
          <table className="stay-table">
            <thead>
              <tr>
                <th scope="col">{copy.stayName}</th>
                <th scope="col">{copy.stayCategory}</th>
                <th scope="col">{copy.stayPrice}</th>
                {timed && (
                  <th scope="col">
                    <Car aria-hidden="true" />
                    {driveHeading}
                  </th>
                )}
                <th scope="col">{copy.staySite}</th>
                <th scope="col">{copy.stayRoute}</th>
              </tr>
            </thead>
            <tbody>
              {travel.stays.map((stay) => {
                // With a place to arrive at, the link opens the drive itself; without one, the lodging on the map.
                const route = arrival
                  ? routeUrl(stay.address, arrival.address)
                  : mapsUrl(stay.address);
                return (
                  <tr key={stay.id}>
                    <th scope="row">
                      {pictureOf(stay) && (
                        <img src={pictureOf(stay)} alt="" loading="lazy" className="stay-photo" />
                      )}
                      <span>
                        <span className="stay-name">{stay.name}</span>
                        {stay.rooms && (
                          <span className="stay-detail">
                            {copy.rooms} : {stay.rooms}
                          </span>
                        )}
                      </span>
                    </th>
                    <td data-label={copy.stayCategory} data-empty={!stay.standing}>
                      {stay.standing ? (
                        <StandingBadge standing={stay.standing} locale={locale} />
                      ) : (
                        dash
                      )}
                    </td>
                    <td
                      data-label={copy.stayPrice}
                      data-empty={!stay.price && !text(stay.notes)}
                      className="stay-price"
                    >
                      <span className="stay-value">
                        {stay.price ? (
                          <span className="stay-amount">{stay.price}</span>
                        ) : text(stay.notes) ? null : (
                          dash
                        )}
                        {text(stay.notes) && (
                          <span className="stay-detail">
                            <RichText value={text(stay.notes)} />
                          </span>
                        )}
                      </span>
                    </td>
                    {timed && (
                      <td data-label={driveHeading} data-empty={!stay.drive}>
                        {driveText(stay.drive ?? 0, locale) || dash}
                      </td>
                    )}
                    <td data-label={copy.staySite} data-empty={!stay.website}>
                      {stay.website ? (
                        <a
                          className="travel-link"
                          href={stay.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${copy.seeSite} — ${stay.name}`}
                        >
                          {copy.seeSite}
                          <ArrowUpRight aria-hidden="true" />
                        </a>
                      ) : (
                        dash
                      )}
                    </td>
                    <td data-label={copy.stayRoute} data-empty={!route}>
                      {route ? (
                        <a
                          className="travel-link"
                          href={route}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${copy.seeRoute} — ${stay.name}`}
                        >
                          {copy.seeRoute}
                          <ArrowUpRight aria-hidden="true" />
                        </a>
                      ) : (
                        dash
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {timed && arrival && (
            <p className="stay-note">
              <Info aria-hidden="true" />
              <span>
                {copy.driveNote.replace("{place}", () => text(arrival.name))}
                {travel.driveCredit && (
                  <>
                    {" "}
                    <a
                      href="https://www.openstreetmap.org/copyright"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {copy.mapCredit}
                    </a>
                    {" · "}
                    {copy.routeCredit}
                    {" · "}
                    <a
                      href="https://www.openstreetmap.org/fixthemap"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {copy.mapFix}
                    </a>
                  </>
                )}
              </span>
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** The small leaf between two rules, under the title of a page. */
function Sprig() {
  return (
    <svg viewBox="0 0 40 24" width="56" height="34" fill="none" aria-hidden="true">
      <path
        d="M6 20C14 15 24 10 35 4"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <path
        d="M12 16.6c-.6-4 1.4-6.6 4.6-7.6.2 3.6-1.4 6.2-4.6 7.600zM19.400 12.600c-.2-3.800 2-6.200 5.200-6.800 0 3.400-1.800 5.800-5.200 6.800zM14 15.800c3 2 6.200 1.800 8.600-.6-2.800-1.800-6-1.600-8.600.6zM21.600 11.800c3 1.800 6 1.400 8.200-1-2.800-1.600-5.800-1.200-8.200 1z"
        fill="currentColor"
        fillOpacity=".55"
      />
    </svg>
  );
}

/** An evening dress, drawn in one line. */
function DressMark() {
  return (
    <svg viewBox="0 0 48 64" width="42" height="56" fill="none" aria-hidden="true">
      <path
        d="M19 3v9c0 3-2 5-4 6l5 6-2 5C11 38 6 49 4 59c7 3 13 3 20 2 7 1 13 1 20-2-2-10-7-21-14-30l-2-5 5-6c-2-1-4-3-4-6V3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M15 18c3 2.500 6 3.200 9 3.200s6-.7 9-3.200M20 24c2.600.9 5.400.9 8 0M18 29c4 1.200 8 1.200 12 0M24 29v32M15 40l-4 20M33 40l4 20"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** A dinner jacket with its bow tie, drawn in one line. */
function JacketMark() {
  return (
    <svg viewBox="0 0 56 64" width="48" height="56" fill="none" aria-hidden="true">
      <path
        d="M20 5 8 11c-3 1.500-5 4.500-5 8v38h50V19c0-3.500-2-6.500-5-8L36 5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M20 5l-6 13 6 5-3 5 11 24 11-24-3-5 6-5-6-13M20 5c2.400 2.200 5 3.300 8 3.300S33.600 7.200 36 5M12 26v31M44 26v31M28 52v5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M28 14.500l-5-3v6l5-3zm0 0 5-3v6l-5-3zM28 24v.01M28 31v.01M28 38v.01"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The address of a dress code picture: the site's own drawing, or an imported one. */
export function dressImageUrl(image: { image: string; url: string }) {
  return image.image === "art:dresscode" ? dressCodeArt : image.url;
}

/**
 * The dress code: one line under the title, what holds for every outfit on a
 * band, a card for her and a card for him beside the illustrations. Only what
 * was written is shown; a free text, if there is one, comes under the cards.
 */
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
  const CardHeading = headingLevel === "h2" ? "h3" : "h4";
  const text = (value: LocalText | undefined) => guestText(value ?? {}, locale, fallback);
  const tagline = text(dressCode.tagline);
  const note = text(dressCode.note);
  const body = text(dressCode.body);
  const cards = [
    { key: "her", title: copy.forHer, mark: <DressMark />, value: text(dressCode.her) },
    { key: "him", title: copy.forHim, mark: <JacketMark />, value: text(dressCode.him) },
  ].filter((card) => card.value);
  const pictures = dressCode.images.filter((image) => dressImageUrl(image));
  return (
    <section id="dresscode" className="wedding-section dress-page scroll-mt-24">
      <Heading className="dress-title font-display">{copy.dressCode}</Heading>
      {tagline && <p className="dress-tagline">{tagline}</p>}
      {note && (
        <p className="dress-band">
          <RichText value={note} />
        </p>
      )}
      <div className="dress-layout" data-art={pictures.length > 0}>
        {(cards.length > 0 || body) && (
          <div className="dress-cards">
            {cards.map((card) => (
              <article key={card.key} className="dress-card">
                <CardHeading className="dress-card-title">
                  {card.mark}
                  <span>{card.title}</span>
                </CardHeading>
                {card.value.split(/\n\s*\n/).map((paragraph, index) => (
                  <p key={index} className="dress-card-text">
                    <RichText value={paragraph} />
                  </p>
                ))}
              </article>
            ))}
            {body && (
              <p className="dress-text">
                <RichText value={body} />
              </p>
            )}
          </div>
        )}
        {pictures.length > 0 && (
          <div className="dress-arts">
            {pictures.map((image) => (
              <img
                key={image.image}
                src={dressImageUrl(image)}
                alt=""
                loading="lazy"
                className="dress-art"
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
