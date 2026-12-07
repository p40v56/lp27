import { useEffect, type CSSProperties } from "react";
import { ArrowRight, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { guestCopy } from "@/lib/guest-copy";
import {
  cardColors,
  cardFonts,
  cardFontsLink,
  cardWords,
  fillCardText,
  mentionsDeadline,
  readInvitationDesign,
  type CardAlign,
  type CardValues,
  type InvitationDesign,
} from "@/lib/invitation-design";
import { formatWeddingDate } from "@/lib/wedding-settings";
import type { InvitationData } from "@/lib/wedding.functions";
import type { WeddingLocale } from "@/lib/wedding-copy";

const sides: Record<CardAlign, { text: CSSProperties["textAlign"]; box: string }> = {
  start: { text: "start", box: "0 auto 0 0" },
  center: { text: "center", box: "0 auto" },
  end: { text: "end", box: "0 0 0 auto" },
};

/** Loads, once, the fonts a design uses beyond those every page of the site already has. */
function useCardFonts(design: InvitationDesign) {
  const link = cardFontsLink(design);
  useEffect(() => {
    if (!link || document.querySelector(`link[data-card-fonts="${link}"]`)) return;
    const tag = document.createElement("link");
    tag.rel = "stylesheet";
    tag.href = link;
    tag.dataset["cardFonts"] = link;
    document.head.appendChild(tag);
  }, [link]);
}

/**
 * The card drawn from its design, for one reader: each block in order, with
 * the reader's words in place of the references. A line whose reference has
 * nothing to show yet is left out, as are the lines about the reply deadline
 * once the wedding day has come. Used for guests and for the administrators'
 * preview alike, so both always show the same thing.
 */
export function InvitationCard({
  design,
  values,
  locale,
  imageUrl,
  weddingDay = false,
  onReply,
}: {
  design: InvitationDesign;
  values: CardValues;
  locale: WeddingLocale;
  imageUrl: string;
  weddingDay?: boolean;
  onReply?: () => void;
}) {
  useCardFonts(design);
  return (
    <>
      {design.blocks.map((block) => {
        if (!block.visible) return null;
        const side = sides[block.align];
        if (block.kind === "image")
          return imageUrl ? (
            <img
              key={block.id}
              data-block={block.id}
              src={imageUrl}
              alt=""
              className="card-image"
              style={{ width: `${block.width}%`, margin: side.box, marginTop: block.space }}
            />
          ) : null;
        if (block.kind === "rule")
          return (
            <span
              key={block.id}
              data-block={block.id}
              className="card-rule"
              style={{ width: block.width, margin: side.box, marginTop: block.space }}
            />
          );
        const typed = cardWords(block.text, locale);
        if (block.kind === "button")
          return (
            <div key={block.id} style={{ textAlign: side.text, marginTop: block.space }}>
              <Button variant="link" className="postcard-rsvp" onClick={onReply}>
                {fillCardText(typed, values, locale) || guestCopy[locale].replies}
                <ArrowRight className="size-4 rtl:rotate-180" />
              </Button>
            </div>
          );
        if (weddingDay && mentionsDeadline(typed)) return null;
        const words = fillCardText(typed, values, locale);
        if (!words) return null;
        return (
          <p
            key={block.id}
            data-block={block.id}
            className="card-line"
            style={{
              fontFamily: cardFonts[block.font].css,
              // The chosen size is the one of a wide screen; the stylesheet brings it down on a narrow card.
              ["--card-size" as string]: block.size,
              color: cardColors[block.color].css,
              textAlign: side.text,
              marginTop: block.space,
              textTransform: block.uppercase ? "uppercase" : undefined,
              fontStyle: block.italic ? "italic" : undefined,
              fontWeight: block.bold ? 700 : undefined,
            }}
          >
            {words}
          </p>
        );
      })}
    </>
  );
}

// The names, date, venue and deadline come from the private settings carried by
// the invitation data; a line with no value yet is simply left out.
export function PrivatePostcard({
  data,
  locale,
  onReply,
  onFindTable,
}: {
  data: InvitationData;
  locale: WeddingLocale;
  onReply: () => void;
  onFindTable: () => void;
}) {
  const copy = guestCopy[locale];
  const { coupleNames, weddingDate, weddingVenue, rsvpDeadline, weddingDay } = data.settings;
  // An additional guest counts once their name has been given.
  const people = data.guests
    .filter(
      (g) =>
        !g.is_plus_one || data.slots.some((s) => s.guest_id === g.id && s.state === "registered"),
    )
    .map((g) => g.name);
  const values: CardValues = {
    group: data.group.display_name,
    people,
    // An administrator looking at a group's card is not one of its recipients: the first person stands in.
    reader: data.recipient?.name ?? people[0] ?? "",
    couple: coupleNames,
    date: formatWeddingDate(weddingDate, locale, true),
    venue: weddingVenue,
    // Non-breaking spaces keep the day, month and year together: the year never
    // ends up alone on a second line.
    deadline: formatWeddingDate(rsvpDeadline, locale).replace(/ /g, "\u00a0"),
  };
  return (
    <div className="private-postcard">
      {weddingDay && (
        <Button className="find-table-primary" onClick={onFindTable}>
          <MapPin />
          {copy.table}
        </Button>
      )}
      <InvitationCard
        design={readInvitationDesign(data.invitationDesign)}
        values={values}
        locale={locale}
        imageUrl={data.postcardUrl}
        weddingDay={weddingDay}
        onReply={onReply}
      />
    </div>
  );
}
