import { useEffect, useRef, useState } from "react";
import monogram from "@/assets/monogram.png";
import { guestCopy } from "@/lib/guest-copy";
import { envelopeDuration } from "@/lib/envelope";
import { localeDirection, type WeddingLocale } from "@/lib/wedding-copy";

// The edge of the wax: a circle that is not quite one, the same at every visit.
const wax = Array.from({ length: 72 }, (_, step) => {
  const angle = (step / 72) * Math.PI * 2;
  const radius = 45.5 + 2.1 * Math.sin(angle * 3 + 0.6) + 1.3 * Math.sin(angle * 7 + 1.9);
  return `${(50 + radius * Math.cos(angle)).toFixed(2)} ${(50 + radius * Math.sin(angle)).toFixed(2)}`;
}).join("L");

/**
 * A sealed envelope over the whole screen, the site's monogram pressed in its
 * wax. It is made of layers that stand behind and in front of the invitation
 * card of the page: the card is the letter inside. A touch (or Enter) breaks
 * the seal: the flap lifts, the card rises out of the envelope and settles in
 * the middle of the page, while the envelope slides down and fades, as if the
 * eye followed the card. For a reader who asked for less motion, the envelope
 * simply fades.
 *
 * Without `onOpened` the envelope is only shown closed, while the page loads.
 */
export function EnvelopeReveal({
  locale,
  onOpened,
}: {
  locale: WeddingLocale;
  onOpened?: () => void;
}) {
  const [opening, setOpening] = useState(false);
  const touch = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const copy = guestCopy[locale];
  const waiting = !onOpened;

  useEffect(() => {
    if (!waiting) touch.current?.focus({ preventScroll: true });
    // The page behind does not scroll while the envelope is closed.
    document.documentElement.classList.add("envelope-shown");
    return () => {
      document.documentElement.classList.remove("envelope-shown");
      window.clearTimeout(timer.current);
    };
  }, [waiting]);

  // The page's frame is told where the envelope stands: its card is the letter, kept inside
  // while the envelope is closed and let out when it opens.
  useEffect(() => {
    const shell = touch.current?.closest(".invitation-shell");
    if (!shell) return;
    shell.setAttribute("data-sealed", opening ? "opening" : "closed");
    return () => shell.removeAttribute("data-sealed");
  }, [opening]);

  function open() {
    if (opening || !onOpened) return;
    setOpening(true);
    const still =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    timer.current = window.setTimeout(onOpened, still ? 350 : envelopeDuration);
  }

  return (
    <>
      <div className="envelope-layer envelope-back" data-opening={opening} aria-hidden="true" />
      <div className="envelope-layer envelope-front" data-opening={opening} aria-hidden="true">
        <div className="envelope-flap envelope-flap-left" />
        <div className="envelope-flap envelope-flap-right" />
        <div className="envelope-lower">
          <div className="envelope-flap envelope-flap-bottom" />
        </div>
      </div>
      <div className="envelope-layer envelope-lid" data-opening={opening} aria-hidden="true">
        <div className="envelope-top">
          <div className="envelope-flap envelope-flap-top" />
        </div>
      </div>
      <div
        className="envelope-layer envelope"
        data-opening={opening}
        data-waiting={waiting}
        ref={touch}
        {...(waiting
          ? { "aria-hidden": true }
          : {
              role: "dialog",
              "aria-modal": true,
              "aria-label": copy.envelopeOpen,
              tabIndex: -1,
              onClick: open,
              onKeyDown: (event: React.KeyboardEvent) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                open();
              },
            })}
        lang={locale}
        dir={localeDirection(locale)}
      >
        <button
          type="button"
          className="envelope-seal"
          aria-label={copy.envelopeOpen}
          tabIndex={waiting ? -1 : 0}
        >
          <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
            <defs>
              <radialGradient id="envelope-wax" cx="38%" cy="32%" r="78%">
                <stop offset="0" stopColor="#f6ecd6" />
                <stop offset="0.55" stopColor="#e6d7b4" />
                <stop offset="1" stopColor="#c9b487" />
              </radialGradient>
            </defs>
            <path d={`M${wax}Z`} fill="url(#envelope-wax)" />
            <circle cx="50" cy="50" r="35" fill="none" stroke="#b9a273" strokeOpacity="0.55" />
            <circle cx="50" cy="50.8" r="35" fill="none" stroke="#fffaf0" strokeOpacity="0.6" />
          </svg>
          <span
            className="envelope-seal-mark"
            style={{
              maskImage: `url(${monogram})`,
              WebkitMaskImage: `url(${monogram})`,
            }}
          />
        </button>
        {!waiting && (
          <p className="envelope-hint" aria-hidden="true">
            {copy.envelopeHint}
          </p>
        )}
      </div>
    </>
  );
}
