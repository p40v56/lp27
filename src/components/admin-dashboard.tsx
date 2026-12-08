import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Armchair,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Circle,
  CircleCheck,
  Download,
  Images,
  Layers,
  LayoutGrid,
  LogOut,
  Mail,
  MailOpen,
  MapPin,
  Menu,
  MessageCircle,
  Settings,
  ShieldCheck,
  Shirt,
  User,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import monogram from "@/assets/monogram.png";
import oliveBranch from "@/assets/olive-branch.svg";
import { adminOverview } from "@/lib/admin.functions";
import { readSettings } from "@/lib/wedding-settings";
import { AdminWeddingSuite, suiteTabs } from "@/components/admin-wedding-suite";
import { ReplyStats } from "@/components/admin-stats";

type Entry = { id: string; name: string; icon: LucideIcon };

/** The notebook's pages, in the order of the side menu: one page alone, then three groups. */
const overview: Entry = { id: "overview", name: "Vue d’ensemble", icon: LayoutGrid };
export const adminMenu: { name: string; entries: Entry[] }[] = [
  {
    name: "Réception",
    entries: [
      { id: "groups", name: "Invités", icon: Users },
      { id: "replies", name: "Réponses", icon: MessageCircle },
      { id: "seating", name: "Placement", icon: Armchair },
      { id: "messages", name: "Messages", icon: Mail },
    ],
  },
  {
    name: "Espace invités",
    entries: [
      { id: "card", name: "Invitation", icon: MailOpen },
      { id: "event", name: "Programme", icon: CalendarDays },
      { id: "travel", name: "Venir et séjourner", icon: MapPin },
      { id: "dress", name: "Dress code", icon: Shirt },
      { id: "photos", name: "Souvenirs", icon: Images },
      { id: "content", name: "Autres pages", icon: Layers },
    ],
  },
  {
    name: "Administration",
    entries: [
      { id: "settings", name: "Réglages", icon: Settings },
      { id: "exports", name: "Exports", icon: Download },
      { id: "audit", name: "Journal", icon: BookOpen },
    ],
  },
];

const entries = [overview, ...adminMenu.flatMap((group) => group.entries)];
const entry = (id: string) => entries.find((one) => one.id === id);

/** The top bar every state of the administration shares: the way back, and what the caller adds. */
export function AdminTop({ start, end }: { start?: ReactNode; end?: ReactNode }) {
  return (
    <header className="admin-top">
      <div className="admin-top-start">
        {start}
        <a className="admin-back" href="/">
          <ArrowLeft aria-hidden="true" />
          Retour au jardin
        </a>
      </div>
      {end}
    </header>
  );
}

/** Who is signed in, and the way out, behind one button. */
function Account({ email, signOut }: { email: string; signOut?: (() => void) | undefined }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !box.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div className="admin-account" ref={box}>
      <button
        type="button"
        className="admin-account-button"
        aria-expanded={open}
        aria-controls="admin-account-panel"
        onClick={() => setOpen((value) => !value)}
      >
        <User aria-hidden="true" />
        Compte
      </button>
      {open && (
        <div id="admin-account-panel" className="admin-account-panel">
          <p className="admin-account-mail" dir="ltr">
            {email}
          </p>
          <p className="admin-account-note">
            <ShieldCheck aria-hidden="true" />
            Accès vérifié
          </p>
          {signOut && (
            <button type="button" className="admin-account-out" onClick={signOut}>
              <LogOut aria-hidden="true" />
              Déconnexion
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function AdminDashboard({ email, signOut }: { email: string; signOut?: () => void }) {
  const fetchOverview = useServerFn(adminOverview);
  const { data } = useSuspenseQuery({
    queryKey: ["admin-overview"],
    queryFn: () => fetchOverview(),
  });
  const [tab, setTab] = useState("overview");
  const [menuOpen, setMenuOpen] = useState(false);
  const settings = readSettings(data.settings);
  const asked = data.events.filter((e) => e.published).length;
  const open = (id: string) => {
    setTab(id);
    setMenuOpen(false);
    window.scrollTo?.({ top: 0 });
  };
  const current = entry(tab);

  // What is left to set up before the first message leaves, each line with the page that settles it.
  const todo: { done: boolean; text: string; page?: Entry | undefined }[] = [
    {
      done:
        !!settings.coupleNames &&
        !!settings.weddingDate &&
        !!settings.weddingVenue &&
        !!settings.rsvpDeadline,
      text: "Renseigner vos prénoms, la date, le lieu et la date limite de réponse",
      page: entry("settings"),
    },
    {
      done: asked > 0,
      text: "Demander une réponse sur au moins un moment du programme",
      page: entry("event"),
    },
    {
      done: settings.senderVerified,
      text: "Valider l’adresse d’envoi des e-mails",
      page: entry("messages"),
    },
    {
      done: settings.sendingEnabled,
      text: "Activer l’envoi réel des e-mails",
      page: entry("messages"),
    },
    ...(typeof data.adminCount === "number"
      ? [{ done: data.adminCount > 1, text: "Ajouter un second administrateur" }]
      : []),
  ];
  const left = todo.filter((line) => !line.done).length;
  // What is left comes first; what is done stays below, ticked.
  const lines = [...todo.filter((line) => !line.done), ...todo.filter((line) => line.done)];

  const item = (one: Entry) => (
    <button
      key={one.id}
      type="button"
      className="admin-nav-item"
      aria-current={tab === one.id ? "page" : undefined}
      onClick={() => open(one.id)}
    >
      <one.icon aria-hidden="true" />
      {one.name}
    </button>
  );

  return (
    <div className="admin-shell">
      <AdminTop
        start={
          <button
            type="button"
            className="admin-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="admin-side"
            onClick={() => setMenuOpen((value) => !value)}
          >
            {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
            Menu
            <span className="admin-menu-current">· {current?.name}</span>
          </button>
        }
        end={<Account email={email} signOut={signOut} />}
      />
      <aside id="admin-side" className="admin-side" data-open={menuOpen}>
        <img className="admin-monogram" src={monogram} alt="" width={760} height={536} />
        <nav className="admin-nav" aria-label="Administration">
          {item(overview)}
          {adminMenu.map((group) => (
            <div key={group.name} className="admin-nav-group" role="group" aria-label={group.name}>
              <p className="admin-nav-label" aria-hidden="true">
                {group.name}
              </p>
              {group.entries.map(item)}
            </div>
          ))}
        </nav>
      </aside>
      <main className="admin-page" data-page={tab}>
        {tab === "overview" ? (
          <>
            <img className="admin-olive" src={oliveBranch} alt="" width={340} height={200} />
            <h1 className="admin-title">Le carnet du mariage</h1>
            <section className="admin-block">
              <h2 className="admin-heading">Les réponses</h2>
              <ReplyStats data={data} />
              <button type="button" className="admin-link" onClick={() => open("replies")}>
                Voir les réponses
                <ArrowRight aria-hidden="true" />
              </button>
            </section>
            <section className="admin-block">
              <h2 className="admin-heading">À préparer</h2>
              {left === 0 && <p className="admin-note">Tout est prêt.</p>}
              <ul className="admin-todo">
                {lines.map((line) => (
                  <li key={line.text} data-done={line.done}>
                    {line.done ? <CircleCheck aria-hidden="true" /> : <Circle aria-hidden="true" />}
                    <span>
                      <span className="sr-only">{line.done ? "Fait : " : "À faire : "}</span>
                      {line.text}
                    </span>
                    {!line.done && line.page && (
                      <button
                        type="button"
                        className="admin-link"
                        onClick={() => open(line.page?.id ?? "overview")}
                      >
                        {line.page.name}
                        <ArrowRight aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
            <section className="admin-block">
              <h2 className="admin-heading">Les invités</h2>
              <p className="admin-note">
                {data.groups.length} groupe(s) · {data.guests.length} personne(s) · {asked}{" "}
                moment(s) demandant une réponse
              </p>
              <button type="button" className="admin-link" onClick={() => open("groups")}>
                Voir les invités
                <ArrowRight aria-hidden="true" />
              </button>
            </section>
          </>
        ) : (
          <h1 className="sr-only">Le carnet du mariage · {current?.name}</h1>
        )}
        {suiteTabs.includes(tab) && <AdminWeddingSuite key={tab} tab={tab} />}
      </main>
    </div>
  );
}
