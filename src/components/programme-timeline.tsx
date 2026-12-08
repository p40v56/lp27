import { useEffect, useRef, type CSSProperties } from "react";
import { CalendarPlus, Navigation } from "lucide-react";
import { RichText } from "./rich-text";
import { artUrl } from "@/lib/programme-art";
import { formatMomentTime, type LocalText } from "@/lib/programme";
import { formatWeddingDate } from "@/lib/wedding-settings";
import { plainText } from "@/lib/rich-text";
import { calendarFile, downloadText, guestText, mapsUrl } from "@/lib/wedding-rules";
import type { WeddingLocale } from "@/lib/wedding-copy";

export type TimelineMoment = {
  id: string;
  date: string;
  time: string;
  title: LocalText;
  body: LocalText;
  image: string;
  imageUrl: string;
  address: string;
  /** The exact start, when guests may add the moment to their calendar; empty otherwise. */
  calendarStart: string;
};

/**
 * The programme as an illustrated timeline, under a title like every other
 * section's: a line down the middle, and each
 * moment on alternating sides with its drawing. As the reader scrolls, the line
 * fills and each moment comes in. Without scripts, or when the reader asked
 * for less motion, everything is simply shown.
 */
export function ProgrammeTimeline({
  moments,
  locale,
  fallback,
  heading,
  directions,
  calendar,
  headingLevel = "h2",
}: {
  moments: TimelineMoment[];
  locale: WeddingLocale;
  fallback: WeddingLocale;
  heading: string;
  directions: string;
  calendar: string;
  headingLevel?: "h2" | "h3";
}) {
  const root = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLOListElement>(null);
  const Heading = headingLevel;
  const text = (value: LocalText) => guestText(value, locale, fallback);
  const dates = [...new Set(moments.map((m) => m.date).filter(Boolean))];
  const signature = moments.map((m) => m.id).join("|");
  // Side by side, a long programme is cut into rows of the same length, six moments at most.
  const columns = Math.max(1, Math.ceil(moments.length / Math.ceil(moments.length / 6)));

  // The line starts at the first moment's dot rather than at the top of the list.
  useEffect(() => {
    const track = line.current;
    if (!track) return;
    const place = () => {
      const first = track.querySelector<HTMLElement>(".programme-text > :first-child");
      if (!first) return;
      // Offsets ignore the entrance animation, which moves the text for a moment.
      let top = first.offsetHeight / 2;
      for (let node: HTMLElement | null = first; node && node !== track;) {
        top += node.offsetTop;
        node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null;
      }
      track.style.setProperty("--programme-start", `${Math.max(0, Math.round(top))}px`);
    };
    place();
    if (typeof ResizeObserver === "undefined") return;
    const watcher = new ResizeObserver(place);
    watcher.observe(track);
    return () => watcher.disconnect();
  }, [signature, locale]);

  useEffect(() => {
    const element = root.current;
    const track = line.current;
    if (!element) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still || typeof IntersectionObserver === "undefined") return;
    element.dataset["animate"] = "on";
    const targets = element.querySelectorAll<HTMLElement>("[data-reveal]");
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset["shown"] = "true";
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.2, rootMargin: "0px 0px -8% 0px" },
    );
    targets.forEach((target) => observer.observe(target));

    // The line fills down to a little past the middle of the window.
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (!track) return;
      const box = track.getBoundingClientRect();
      const start = parseFloat(track.style.getPropertyValue("--programme-start")) || 0;
      // Full once the end of the line is on screen, however short the page below it.
      const reached =
        box.bottom <= window.innerHeight * 0.94
          ? 1
          : (window.innerHeight * 0.62 - box.top - start) / Math.max(1, box.height - start);
      track.style.setProperty("--programme-progress", String(Math.min(1, Math.max(0, reached))));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    // Captured, so that scrolling inside a dialog counts as well.
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onScroll);
      delete element.dataset["animate"];
    };
  }, [signature]);

  return (
    <div className="programme" ref={root}>
      <header className="programme-head" data-reveal>
        <Heading className="programme-title font-display text-4xl sm:text-5xl">{heading}</Heading>
        {dates.length === 1 && (
          <p className="programme-date mt-3 text-muted-foreground">
            {formatWeddingDate(dates[0] ?? "", locale)}
          </p>
        )}
      </header>
      <div className="programme-frise">
        <ol
          className="programme-line"
          ref={line}
          style={{ "--programme-columns": columns } as CSSProperties}
        >
          {moments.map((moment, index) => {
            const picture = moment.imageUrl || artUrl(moment.image);
            const route = mapsUrl(moment.address);
            const newDay = dates.length > 1 && moment.date !== moments[index - 1]?.date;
            // Where the moment stands in its row, for the line that joins the dots side by side.
            const first = index % columns === 0;
            const last = index % columns === columns - 1 || index === moments.length - 1;
            return (
              <li
                key={moment.id}
                className="programme-moment"
                data-side={index % 2 ? "end" : "start"}
                data-row={first && last ? "only" : first ? "start" : last ? "end" : "middle"}
                data-reveal
                style={{ "--programme-order": index } as CSSProperties}
              >
                {/* Over several days, every moment keeps the place of a day line, so that side by side the drawings stay level. */}
                {dates.length > 1 && (
                  <p
                    className="programme-day"
                    data-empty={!(newDay && moment.date)}
                    aria-hidden={!(newDay && moment.date) || undefined}
                  >
                    {newDay && moment.date ? formatWeddingDate(moment.date, locale) : "\u00a0"}
                  </p>
                )}
                <div className="programme-art">
                  {picture && <img src={picture} alt="" loading="lazy" decoding="async" />}
                </div>
                <div className="programme-text">
                  {moment.time && (
                    <time className="programme-time" dateTime={moment.time}>
                      {formatMomentTime(moment.time, locale)}
                    </time>
                  )}
                  <h3 className="programme-name">{text(moment.title)}</h3>
                  {text(moment.body) && (
                    <p className="programme-body">
                      <RichText value={text(moment.body)} />
                    </p>
                  )}
                  {(route || moment.calendarStart) && (
                    <div className="programme-actions">
                      {route && (
                        <a
                          className="programme-route"
                          href={route}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${directions} — ${text(moment.title)}`}
                        >
                          <Navigation className="size-3.5" />
                          {directions}
                        </a>
                      )}
                      {moment.calendarStart && (
                        <button
                          type="button"
                          className="programme-route"
                          aria-label={`${calendar} — ${text(moment.title)}`}
                          onClick={() =>
                            downloadText(
                              "invitation.ics",
                              calendarFile(
                                {
                                  id: moment.id,
                                  starts_at: moment.calendarStart,
                                  name: { [locale]: plainText(text(moment.title)) },
                                  venue: { [locale]: moment.address },
                                },
                                locale,
                              ),
                              "text/calendar",
                            )
                          }
                        >
                          <CalendarPlus className="size-3.5" />
                          {calendar}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
