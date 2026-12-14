import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { CalendarDays, ChevronRight, CircleCheck, Ellipsis, LogOut, Mail, X } from "lucide-react";
import { guestCopy } from "@/lib/guest-copy";
import { monogram } from "@/lib/monogram";
import type { WeddingLocale } from "@/lib/wedding-copy";

const languages = [
  ["fr", "Français"],
  ["en", "English"],
  ["ar", "عربي"],
] as const;

/** An olive sprig, drawn for the site: a stem that rises to the right, and its leaves on either side. */
export function Sprig({ className }: { className?: string }) {
  // One leaf: an almond that starts on the stem and points away from it.
  const leaf = "M0 0C5 -5.5 15 -6 23 0C15 6 5 5.5 0 0Z";
  const along = [0, 1, 2, 3, 4, 5, 6];
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true" focusable="false">
      <path
        d="M6 94C28 76 56 50 92 10"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      {along.map((step) => {
        const x = 14 + step * 11.5;
        const y = 87 - step * 11.6;
        // Leaves alternate: one above the stem, the next below.
        const turn = step % 2 ? -8 : -84;
        return (
          <path
            key={step}
            d={leaf}
            fill="currentColor"
            opacity={0.55 + (step % 3) * 0.12}
            transform={`translate(${x} ${y}) rotate(${turn})`}
          />
        );
      })}
      <path
        d={leaf}
        fill="currentColor"
        opacity="0.7"
        transform="translate(88 14) rotate(-48) scale(0.7)"
      />
    </svg>
  );
}

/**
 * The small crest on top of the guest pages of a phone or a tablet: the
 * couple's two initials between two sprigs. Without two names, the sprigs alone.
 */
export function SpaceCrest({ names }: { names: string }) {
  const letters = monogram(names);
  return (
    <div className="space-crest" aria-hidden="true">
      <Sprig className="space-crest-sprig space-crest-sprig-start" />
      {letters && (
        <span className="space-crest-letters" dir="ltr">
          {letters[0]}
          <small>&amp;</small>
          {letters[1]}
        </span>
      )}
      <Sprig className="space-crest-sprig" />
    </div>
  );
}

/**
 * The menu of a phone or a tablet: a bar at the bottom of the screen with the
 * card, the programme and the reply, and "More", which opens the other pages,
 * the language, and the way out. A wide screen keeps its menu on top; which of
 * the two shows is the stylesheet's business.
 */
export function SpaceTabs({
  locale,
  current,
  menu,
  privacy,
  onCard,
  onPage,
  onLocale,
  onPrivacy,
  onSignOut,
}: {
  locale: WeddingLocale;
  /** "card" for the invitation card, else the page of the guest space that is shown. */
  current: string;
  /** Every page of the guest space, as its menu lists them. */
  menu: [string, string][];
  privacy: boolean;
  onCard: () => void;
  onPage: (id: string) => void;
  onLocale: (locale: WeddingLocale) => void;
  onPrivacy?: () => void;
  onSignOut?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const copy = guestCopy[locale];
  const main = ["itinerary", "replies"];
  const others = menu.filter(([id]) => !main.includes(id));
  const inOthers = others.some(([id]) => id === current);
  const go = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  const tab = (id: string, label: string, icon: React.ReactNode, action: () => void) => (
    <button
      type="button"
      className="space-tab"
      aria-current={current === id ? "page" : undefined}
      onClick={action}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
  return (
    <>
      <nav className="space-tabs" aria-label={copy.tabsLabel}>
        {tab("card", copy.tabCard, <Mail />, onCard)}
        {tab("itinerary", copy.tabProgramme, <CalendarDays />, () => onPage("itinerary"))}
        {tab("replies", copy.tabReply, <CircleCheck />, () => onPage("replies"))}
        <button
          type="button"
          className="space-tab"
          aria-haspopup="dialog"
          aria-expanded={open}
          data-active={inOthers || undefined}
          onClick={() => setOpen(true)}
        >
          <Ellipsis />
          <span>{copy.tabMore}</span>
        </button>
      </nav>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="space-sheet-veil" />
          <Dialog.Content
            className="space-sheet"
            dir={locale === "ar" ? "rtl" : "ltr"}
            lang={locale}
            aria-describedby={undefined}
          >
            <div className="space-sheet-head">
              <Dialog.Title className="space-sheet-title">{copy.moreTitle}</Dialog.Title>
              <Dialog.Close className="space-sheet-close" aria-label={copy.close}>
                <X />
              </Dialog.Close>
            </div>
            <ul className="space-sheet-list">
              {others.map(([id, label]) => (
                <li key={id}>
                  <button
                    type="button"
                    aria-current={current === id ? "page" : undefined}
                    onClick={go(() => onPage(id))}
                  >
                    <span>{label}</span>
                    <ChevronRight className="rtl:rotate-180" />
                  </button>
                </li>
              ))}
              <li>
                <label className="space-sheet-language">
                  <span>{copy.language}</span>
                  <select
                    value={locale}
                    onChange={(event) => {
                      const chosen = languages.find(([value]) => value === event.target.value);
                      if (chosen) onLocale(chosen[0]);
                    }}
                  >
                    {languages.map(([value, label]) => (
                      <option key={value} value={value} lang={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </li>
            </ul>
            {(privacy || onSignOut) && (
              <div className="space-sheet-end">
                {privacy && onPrivacy && (
                  <button type="button" onClick={go(onPrivacy)}>
                    {copy.privacy}
                  </button>
                )}
                {onSignOut && (
                  <button type="button" onClick={go(onSignOut)}>
                    <LogOut />
                    {copy.signOut}
                  </button>
                )}
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
