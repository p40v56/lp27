import { useState, useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { guestInvitation, updateGuestDetails, type InvitationData } from "@/lib/wedding.functions";
import { guestCopy } from "@/lib/guest-copy";
import { guestText, promisesSong } from "@/lib/wedding-rules";
import { hasTravel } from "@/lib/site-pages";
import { DressCodeSection, TravelSection } from "./guest-pages";
import { localeDirection, type WeddingLocale } from "@/lib/wedding-copy";
import { supabase } from "@/integrations/supabase/client";
import { PublicPostcard } from "./public-postcard";
import { SongPicker } from "./guest-rsvp";
import { GroupRsvp } from "./group-rsvp";
import { PrivatePostcard } from "./private-postcard";
import { invitationDesignCopy } from "@/lib/invitation-design-copy";
import { Seating, Memories, type SeatingData } from "./guest-extras";
import { LanguageChoice } from "./language-choice";
import { ProgrammeTimeline } from "./programme-timeline";
import { spaceTitle } from "@/lib/site-description";
import { SpaceCrest, SpaceTabs } from "./space-tabs";
import { EnvelopeReveal } from "./envelope-reveal";
import { envelopeDue, envelopeLikely, markEnvelopeOpened, readEnvelopeMode } from "@/lib/envelope";
import garden from "@/assets/public-garden.asset.json";

export type InvitationView = "card" | "space";

export function InvitationPage({
  groupId,
  section,
  view = "card",
}: {
  groupId?: string;
  section?: string;
  view?: InvitationView;
}) {
  const fetch = useServerFn(guestInvitation);
  const cache = useQueryClient();
  const [offline, setOffline] = useState<SeatingData | null>(null);
  // The card may first be a sealed envelope: when, is the administrators' choice. Never over the
  // guest space, a section, or an administrator's preview; and once opened, not again on this page.
  const [opened, setOpened] = useState(false);
  const enveloped = view === "card" && !groupId && !section && !opened;
  const query = useQuery({
    queryKey: ["guest-invitation", groupId ?? "own"],
    retry: false,
    refetchOnReconnect: true,
    queryFn: async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) return null;
      return fetch({ data: groupId ? { groupId } : {} });
    },
  });
  useEffect(() => {
    const restore = async () => {
      if (navigator.onLine) return;
      const { data } = await supabase.auth.getSession();
      const saved = localStorage.getItem("wedding-seating");
      if (data.session && saved) {
        try {
          const stored = JSON.parse(saved) as { userId: string; data: SeatingData };
          if (stored.userId === data.session.user.id) setOffline(stored.data);
        } catch {
          localStorage.removeItem("wedding-seating");
        }
      }
    };
    void restore();
    const reconnect = () => {
      setOffline(null);
      void cache.invalidateQueries({ queryKey: ["guest-invitation"] });
    };
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [cache]);
  useEffect(() => {
    if (query.error && navigator.onLine) {
      localStorage.removeItem("wedding-seating");
      setOffline(null);
    }
  }, [query.error]);
  useEffect(() => {
    if (!query.data || groupId) return;
    const data = query.data;
    void supabase.auth.getSession().then(({ data: session }) => {
      if (session.session)
        localStorage.setItem(
          "wedding-seating",
          JSON.stringify({
            userId: session.session.user.id,
            data: {
              tables: data.tables,
              seats: data.seats,
              group: data.group,
              settings: data.settings,
            },
          }),
        );
    });
  }, [query.data, groupId]);
  if (offline)
    return (
      <main className="mx-auto max-w-6xl px-6">
        <p className="pt-8 text-sm text-muted-foreground">{guestCopy.fr.offline}</p>
        <Seating data={offline} locale="fr" />
      </main>
    );
  if (query.isPending)
    return (
      <main className="flex min-h-svh items-center justify-center bg-background">
        <p role="status" className="font-display text-2xl">
          {guestCopy.fr.waiting}
        </p>
        {/* Arriving by a link, the envelope is there from the first instant, closed. */}
        {enveloped && envelopeLikely() && <EnvelopeReveal locale="fr" />}
      </main>
    );
  if (!query.data || query.error) return <PublicPostcard />;
  const language = query.data.recipient?.preferred_language ?? query.data.group.preferred_language;
  return (
    <PrivateInvitation
      data={query.data}
      view={view}
      {...(section ? { section } : {})}
      preview={!!groupId}
      {...(enveloped && envelopeDue(readEnvelopeMode(query.data.settings.envelope))
        ? {
            // The envelope stands around the card: the card is the letter that comes out of it.
            envelope: (
              <EnvelopeReveal
                locale={language === "en" || language === "ar" ? language : "fr"}
                onOpened={() => {
                  markEnvelopeOpened();
                  setOpened(true);
                }}
              />
            ),
          }
        : {})}
    />
  );
}

/**
 * The frame every private page shares with the landing page: the garden behind,
 * the language choice on top, and one white card inside a double gold line.
 */
function InvitationShell({
  locale,
  onLocale,
  wide = false,
  preview = false,
  tabs,
  envelope,
  children,
}: {
  locale: WeddingLocale;
  onLocale: (locale: WeddingLocale) => void;
  wide?: boolean;
  preview?: boolean;
  /** The menu of a phone or a tablet, at the bottom of the screen; the language then moves into it. */
  tabs?: ReactNode;
  /** The sealed envelope a personal link arrives as, in layers behind and in front of the card. */
  envelope?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main
      className="invitation-shell"
      data-preview={preview}
      data-tabs={!!tabs}
      dir={localeDirection(locale)}
      lang={locale}
    >
      <img className="invitation-shell-art" src={garden.url} alt="" />
      <LanguageChoice locale={locale} onChange={onLocale} />
      <div className={wide ? "invitation-card invitation-card-wide" : "invitation-card"}>
        {children}
      </div>
      {tabs}
      {envelope}
    </main>
  );
}

export function PrivateInvitation({
  data,
  section,
  view = "card",
  preview = false,
  envelope,
}: {
  data: InvitationData;
  section?: string;
  view?: InvitationView;
  preview?: boolean;
  envelope?: ReactNode;
}) {
  const cache = useQueryClient();
  const navigate = useNavigate();
  const update = useServerFn(updateGuestDetails);
  const initial = data.recipient?.preferred_language ?? data.group.preferred_language;
  const [locale, setLocale] = useState<WeddingLocale>(
    initial === "en" || initial === "ar" ? initial : "fr",
  );
  // The administrators' preview lives inside a dialog: it switches between the
  // card and the guest space in place instead of changing the address.
  const [previewView, setPreviewView] = useState<InvitationView>(view);
  const current = preview ? previewView : view;
  const weddingDay = data.settings.weddingDay;
  const design = invitationDesignCopy[locale];
  const [password, setPassword] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");
  const copy = guestCopy[locale];
  const text = (v: unknown) => guestText(v, locale, data.settings.defaultLanguage);
  const currentSection = section ? data.sections.find((s) => s.slug === section) : null;

  // The guest space is a set of pages, one per section, reached from its menu.
  // Each page has its own address (/reponse#seating), so links and the back button work.
  const extraSections = data.sections.filter(
    (s) => !["welcome", "travel", "privacy"].includes(s.slug),
  );
  // "Travel and stay" shows once the administrators filled it in; until they save it once,
  // the older free text of the Content tab stands in.
  const travelText = data.sections.find((s) => s.slug === "travel");
  const showTravel = hasTravel(data.travel) || (!data.travel.saved && !!travelText);
  const menu: [string, string][] = [
    ["itinerary", copy.itinerary],
    ["replies", copy.replies],
    ...(data.dressCode ? [["dresscode", copy.dressCode] as [string, string]] : []),
    ...(showTravel ? [["travel", copy.travel] as [string, string]] : []),
    ["playlist", copy.playlist],
    ...extraSections.map((s): [string, string] => [`section-${s.slug}`, text(s.title)]),
    ["seating", copy.table],
    ["photos", copy.photos],
  ];
  const pageIds = menu.map(([id]) => id).join("|");
  // The guest space opens on the programme; on the wedding day, on the table plan.
  const home = weddingDay ? "seating" : "itinerary";
  const [page, setPage] = useState(home);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (preview || section || current !== "space") return;
    const read = () => {
      const target = decodeURIComponent(window.location.hash.slice(1));
      setPage(pageIds.split("|").includes(target) ? target : home);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [preview, section, current, pageIds, home]);

  // Each page of the space bears, in the browser tab, the title the administrators gave it.
  useEffect(() => {
    if (preview || section || current !== "space") return;
    let alive = true;
    void import("@/lib/site.functions")
      .then((site) => site.siteInfoOnce())
      .then((site) => {
        const title = spaceTitle(page, site);
        if (alive && title) document.title = title;
      })
      .catch(() => {
        // The tab keeps the title it had.
      });
    return () => {
      alive = false;
    };
  }, [preview, section, current, page]);

  function openPage(id: string) {
    // In the administrators' preview the address is left alone.
    if (preview || window.location.hash.slice(1) === id) setPage(id);
    else window.location.hash = id;
    requestAnimationFrame(() => {
      const bar = top.current;
      if (typeof bar?.scrollIntoView !== "function") return;
      bar.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
        block: "start",
      });
    });
  }
  function openSpace(target?: string) {
    if (preview) {
      setPreviewView("space");
      setPage(target ?? home);
    } else void navigate({ to: "/reponse", ...(target ? { hash: target } : {}) });
  }
  function openCard() {
    if (preview) setPreviewView("card");
    else void navigate({ to: "/invitation" });
  }
  async function changeLocale(value: WeddingLocale) {
    setLocale(value);
    if (preview) return;
    // Remember the choice for the next page and the next visit.
    cache.setQueryData<InvitationData | null>(["guest-invitation", "own"], (old) =>
      old?.recipient ? { ...old, recipient: { ...old.recipient, preferred_language: value } } : old,
    );
    try {
      await update({ data: { kind: "language", groupId: data.group.id, locale: value } });
    } catch {
      // The page still switches language; only the saved preference is left unchanged.
    }
  }
  async function signOut() {
    localStorage.removeItem("wedding-seating");
    await cache.cancelQueries();
    await supabase.auth.signOut();
    cache.clear();
    window.location.assign("/");
  }
  async function createPassword(e: FormEvent) {
    e.preventDefault();
    const { error } = await supabase.auth.updateUser({ password });
    setPasswordMessage(error ? copy.error : copy.passwordSaved);
    setPassword("");
  }

  const activeGuests = data.guests.filter(
    (g) =>
      !g.is_plus_one || data.slots.some((s) => s.guest_id === g.id && s.state === "registered"),
  );
  const savedReplies = data.responses.filter(
    (r) =>
      activeGuests.some((g) => g.id === r.guest_id) && data.events.some((e) => e.id === r.event_id),
  );
  const promised = data.songs.filter((s) => activeGuests.some((g) => g.id === s.guest_id));
  // The song promise belongs to the guests who said they come to the dancing.
  const dancers = activeGuests.filter((g) =>
    promisesSong(
      data.responses
        .filter((r) => r.guest_id === g.id && r.attending === true)
        .map((r) => r.event_id),
      data.songEvents,
    ),
  );
  if (section === "travel" && showTravel)
    return (
      <InvitationShell locale={locale} onLocale={changeLocale} wide preview={preview}>
        <Button variant="link" asChild className="space-back">
          <Link to="/reponse">
            <ArrowLeft className="size-4 rtl:rotate-180" />
            {design.back}
          </Link>
        </Button>
        <TravelSection
          travel={data.travel}
          legacy={text(travelText?.body)}
          locale={locale}
          fallback={data.settings.defaultLanguage}
        />
      </InvitationShell>
    );
  if (section && !currentSection) return <PublicPostcard />;

  if (section)
    return (
      <InvitationShell locale={locale} onLocale={changeLocale} wide preview={preview}>
        <Button variant="link" asChild className="space-back">
          <Link to="/reponse">
            <ArrowLeft className="size-4 rtl:rotate-180" />
            {copy.replies}
          </Link>
        </Button>
        <h1 className="mt-6 font-display text-4xl sm:text-5xl">{text(currentSection?.title)}</h1>
        <div className="mt-8 whitespace-pre-wrap text-base leading-8">
          {text(currentSection?.body)}
        </div>
      </InvitationShell>
    );

  // On a phone or a tablet the menu is a bar at the bottom of the screen, on the card as in the space.
  const tabs = (shown: string) => (
    <SpaceTabs
      locale={locale}
      current={shown}
      menu={menu}
      privacy={!preview && data.sections.some((s) => s.slug === "privacy")}
      onCard={openCard}
      onPage={(id) => (current === "space" ? openPage(id) : openSpace(id))}
      onLocale={(value) => void changeLocale(value)}
      onPrivacy={() => void navigate({ to: "/confidentialite" })}
      {...(preview ? {} : { onSignOut: () => void signOut() })}
    />
  );

  if (current === "card")
    return (
      <InvitationShell
        locale={locale}
        onLocale={changeLocale}
        preview={preview}
        tabs={tabs("card")}
        {...(envelope ? { envelope } : {})}
      >
        <PrivatePostcard
          data={data}
          locale={locale}
          onReply={() => openSpace()}
          onFindTable={() => openSpace("seating")}
        />
      </InvitationShell>
    );

  return (
    <InvitationShell
      locale={locale}
      onLocale={changeLocale}
      wide
      preview={preview}
      tabs={tabs(page)}
    >
      <SpaceCrest />
      <div className="space-anchor" ref={top} />
      <div className="space-top">
        <Button variant="link" className="space-back" onClick={openCard}>
          <ArrowLeft className="size-4 rtl:rotate-180" />
          {design.back}
        </Button>
        <nav aria-label={copy.invitation} className="space-links">
          {menu.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              aria-current={page === id ? "page" : undefined}
              onClick={(event) => {
                event.preventDefault();
                openPage(id);
              }}
            >
              {label}
            </a>
          ))}
        </nav>
      </div>
      <div className="space-pages">
        {/* The reply stays in place while other pages are read, so nothing typed is lost. */}
        <div hidden={page !== "replies"}>
          <GroupRsvp data={data} locale={locale} />
          {savedReplies.length > 0 && (promised.length > 0 || !preview) && (
            <section className="wedding-section">
              {promised.length > 0 && (
                <>
                  <h3 className="font-display text-xl">{copy.songsPromised}</h3>
                  <ul className="mb-6 mt-3 space-y-2 text-sm">
                    {promised.map((s) => (
                      <li key={s.id}>
                        {data.guests.find((g) => g.id === s.guest_id)?.name} — {s.title}
                        {s.artist ? ` · ${s.artist}` : ""}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {!preview && (
                <form onSubmit={createPassword} className="flex max-w-xl flex-wrap gap-3">
                  <Input
                    aria-label={copy.password}
                    placeholder={copy.password}
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="min-w-48 flex-1"
                  />
                  <Button variant="outline">{copy.passwordSave}</Button>
                  {passwordMessage && (
                    <p role="status" className="w-full text-sm">
                      {passwordMessage}
                    </p>
                  )}
                </form>
              )}
            </section>
          )}
        </div>
        {page === "itinerary" && (
          <section id="itinerary" className="wedding-section scroll-mt-24">
            {data.programme.length > 0 ? (
              <ProgrammeTimeline
                moments={data.programme}
                locale={locale}
                fallback={data.settings.defaultLanguage}
                heading={copy.itinerary}
                directions={copy.directions}
                calendar={copy.calendar}
              />
            ) : (
              <>
                <h2 className="font-display text-4xl sm:text-5xl">{copy.itinerary}</h2>
                <p className="mt-6 text-muted-foreground">{copy.empty}</p>
              </>
            )}
          </section>
        )}
        {page === "playlist" && (
          <section id="playlist" className="wedding-section scroll-mt-24">
            <h2 className="font-display text-4xl sm:text-5xl">{design.music}</h2>
            <p className="mt-3 text-muted-foreground">{design.musicIntro}</p>
            <div className="mt-8 grid gap-8 lg:grid-cols-2">
              {dancers.map((g) => (
                <div key={g.id}>
                  <h3 className="mb-5 font-display text-2xl">{g.name}</h3>
                  <SongPicker guestId={g.id} data={data} locale={locale} />
                </div>
              ))}
            </div>
            {!dancers.length && (
              <p className="border-l-2 border-stationery-gold pl-5 text-muted-foreground">
                {copy.songAfterReply}
              </p>
            )}
          </section>
        )}
        {extraSections.map(
          (s) =>
            page === `section-${s.slug}` && (
              <section key={s.id} className="wedding-section">
                <h2 className="font-display text-4xl sm:text-5xl">{text(s.title)}</h2>
                <p className="mt-6 whitespace-pre-wrap leading-7">{text(s.body)}</p>
              </section>
            ),
        )}
        {page === "dresscode" && data.dressCode && (
          <DressCodeSection
            dressCode={data.dressCode}
            locale={locale}
            fallback={data.settings.defaultLanguage}
          />
        )}
        {page === "travel" && (
          <TravelSection
            travel={data.travel}
            legacy={text(travelText?.body)}
            locale={locale}
            fallback={data.settings.defaultLanguage}
          />
        )}
        {page === "seating" && <Seating data={data} locale={locale} />}
        {page === "photos" && <Memories data={data} locale={locale} />}
      </div>
      {!preview && (
        <div className="space-end">
          {data.sections.some((s) => s.slug === "privacy") && (
            <Button asChild variant="link">
              <Link to="/confidentialite">{copy.privacy}</Link>
            </Button>
          )}
          <Button variant="link" onClick={signOut}>
            <LogOut className="size-4" />
            {copy.signOut}
          </Button>
        </div>
      )}
    </InvitationShell>
  );
}
