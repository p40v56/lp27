import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { CalendarDays, ChevronRight, CircleCheck, Ellipsis, LogOut, Mail, X } from "lucide-react";
import { guestCopy } from "@/lib/guest-copy";
import monogram from "@/assets/monogram.png";
import type { WeddingLocale } from "@/lib/wedding-copy";

const languages = [
  ["fr", "Français"],
  ["en", "English"],
  ["ar", "عربي"],
] as const;

/**
 * The crest on top of the guest pages of a phone or a tablet: the site's
 * monogram, the same picture as on the landing page.
 */
export function SpaceCrest() {
  return <img className="space-crest" src={monogram} alt="" width={760} height={536} />;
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
