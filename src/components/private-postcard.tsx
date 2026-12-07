import { ArrowRight, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { guestCopy } from "@/lib/guest-copy";
import { invitationDesignCopy } from "@/lib/invitation-design-copy";
import { formatWeddingDate } from "@/lib/wedding-settings";
import type { InvitationData } from "@/lib/wedding.functions";
import type { WeddingLocale } from "@/lib/wedding-copy";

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
  const c = invitationDesignCopy[locale];
  const copy = guestCopy[locale];
  const { coupleNames, weddingDate, weddingVenue, rsvpDeadline, weddingDay } = data.settings;
  const date = formatWeddingDate(weddingDate, locale, true);
  // Non-breaking spaces keep the day, month and year together: the year never
  // ends up alone on a second line.
  const deadline = formatWeddingDate(rsvpDeadline, locale).replace(/ /g, " ");
  return (
    <div className="private-postcard">
      {weddingDay && (
        <Button className="find-table-primary" onClick={onFindTable}>
          <MapPin />
          {copy.table}
        </Button>
      )}
      {data.postcardUrl && <img src={data.postcardUrl} alt="" className="private-chateau" />}
      <p className="postcard-greeting">
        {c.dear} <span>{data.group.display_name}</span>
      </p>
      <h1 className="postcard-date-title">{c.saveDate}</h1>
      <span className="postcard-rule" />
      {coupleNames && (
        <>
          <p className="postcard-small">{c.weddingOf}</p>
          <p className="postcard-couple">{coupleNames}</p>
        </>
      )}
      {date && <p className="postcard-date">{date}</p>}
      {weddingVenue && <p className="postcard-venue">{weddingVenue}</p>}
      <span className="postcard-rule" />
      {deadline && !weddingDay && (
        <p className="postcard-deadline">{c.deadline.replace("{date}", deadline)}</p>
      )}
      <Button variant="link" className="postcard-rsvp" onClick={onReply}>
        {c.rsvp}
        <ArrowRight className="size-4 rtl:rotate-180" />
      </Button>
    </div>
  );
}
