import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MapPin, Shirt, Users, CalendarDays, Settings2, SlidersHorizontal, BookOpen, LayoutDashboard, Check, Clock3, Pause, ShieldCheck, ClipboardList, PenLine, Armchair, Images, Mail, Download, MailOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminOverview } from "@/lib/admin.functions";
import { readSettings } from "@/lib/wedding-settings";
import { AdminWeddingSuite, suiteTabs } from "@/components/admin-wedding-suite";
import { ReplyStats } from "@/components/admin-stats";
import { SpotifyCheck } from "@/components/admin-spotify";

export function AdminDashboard({email}:{email:string}) {
  const fetchOverview = useServerFn(adminOverview);
  const {data} = useSuspenseQuery({queryKey:["admin-overview"],queryFn:()=>fetchOverview()});
  const [tab,setTab] = useState("overview");
  const [search,setSearch] = useState("");
  const [message,setMessage] = useState("");
  const postcard = readSettings(data.settings);
  const noPublishedEvent = !data.events.some(e=>e.published);
  const postcardMissing = !postcard.coupleNames || !postcard.weddingDate || !postcard.weddingVenue || !postcard.rsvpDeadline;
  const services = [
    {name:"Base de données",detail:"Comptes et informations privées, dans votre projet Supabase",state:"Prêt",ready:true},
    {name:"Stockage des photos",detail:"Espace privé · publication après approbation",state:"Espace créé",ready:true},
    {name:"E-mail (Resend)",detail:postcard.sendingEnabled ? `Envoi réel activé depuis ${postcard.senderEmail}` : postcard.senderVerified ? "Adresse d’expédition testée · envoi réel désactivé" : data.services.resendConnected ? "Connecté · adresse d’expédition à tester dans l’onglet Messages" : "Connexion nécessaire",state:postcard.sendingEnabled ? "Prêt" : data.services.resendConnected ? "À finaliser" : "À connecter",ready:postcard.sendingEnabled},
    {name:"Spotify",detail:data.services.spotifyConnected ? "Identifiants enregistrés · testez la recherche ci-dessous" : "Identifiants à enregistrer dans le projet · en attendant, les invités saisissent le titre et l’artiste à la main",state:data.services.spotifyConnected ? "À tester" : "À connecter",ready:false},
    {name:"WhatsApp",detail:postcard.whatsappEnabled&&postcard.whatsappVerified ? `Envoi automatique avec le modèle ${postcard.whatsappTemplate}` : "Pas d’envoi automatique · message pré-rempli à envoyer à la main depuis l’onglet Messages",state:postcard.whatsappEnabled&&postcard.whatsappVerified ? "Prêt" : "À la main",ready:postcard.whatsappEnabled&&postcard.whatsappVerified},
    {name:"Sauvegardes",detail:"Elles dépendent de l’offre de votre projet Supabase · à vérifier dans son tableau de bord",state:"À vérifier",ready:false},
  ];
  const filtered = data.guests.filter(g=>g.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  return <div className="mx-auto max-w-6xl py-8 sm:py-12">
    <div className="mb-8 flex flex-wrap items-start justify-between gap-5">
      <div><p className="text-xs uppercase text-muted-foreground">Votre espace privé</p><h1 className="mt-2 font-display text-4xl sm:text-5xl">Le carnet du mariage</h1><p className="mt-3 text-sm text-muted-foreground">{email}</p></div>
      <span className="inline-flex items-center gap-2 text-xs text-primary"><ShieldCheck className="size-4" />Accès vérifié</span>
    </div>
    <nav className="mb-10 flex flex-wrap gap-1 border-y py-3" aria-label="Administration">
      {[{id:"overview",name:"Vue d’ensemble",icon:LayoutDashboard},{id:"groups",name:"Invités",icon:Users},{id:"replies",name:"Réponses",icon:ClipboardList},{id:"settings",name:"Réglages",icon:SlidersHorizontal},{id:"card",name:"Invitation",icon:MailOpen},{id:"event",name:"Programme",icon:CalendarDays},{id:"travel",name:"Venir et séjourner",icon:MapPin},{id:"dress",name:"Dress code",icon:Shirt},{id:"messages",name:"Messages",icon:Mail},{id:"content",name:"Autres pages",icon:PenLine},{id:"seating",name:"Placement",icon:Armchair},{id:"photos",name:"Souvenirs",icon:Images},{id:"exports",name:"Exports",icon:Download},{id:"services",name:"Services",icon:Settings2},{id:"audit",name:"Journal",icon:BookOpen}].map(item=><Button key={item.id} variant={tab===item.id?"secondary":"ghost"} aria-pressed={tab===item.id} className="min-h-11" onClick={()=>{setTab(item.id);setMessage("");}}><item.icon />{item.name}</Button>)}
    </nav>
    {tab === "overview" && <>
      <ReplyStats data={data} />
      <p className="mb-12 border-b pb-8 text-sm text-muted-foreground">{data.groups.length} groupe(s) · {data.events.filter(e=>e.published).length} moment(s) demandant une réponse · <Button variant="link" className="h-auto p-0" onClick={()=>setTab("replies")}>Voir le détail des réponses →</Button></p>
      <div className="grid gap-12 md:grid-cols-2">
        <section><h2 className="font-display text-3xl">À préparer</h2><div className="mt-6 space-y-5">{noPublishedEvent && <p className="flex gap-3 text-sm leading-6"><Clock3 className="mt-1 size-4 shrink-0 text-destructive" /><span>Aucun moment du programme ne demande de réponse : les invités ne voient ni les boutons de présence ni le choix du plat. Cochez « Demander une réponse » sur un moment dans <Button variant="link" className="h-auto p-0" onClick={()=>setTab("event")}>Programme</Button>.</span></p>}{postcardMissing && <p className="flex gap-3 text-sm leading-6"><Clock3 className="mt-1 size-4 shrink-0 text-destructive" /><span>Renseigner vos prénoms, la date, le lieu et la date limite dans <Button variant="link" className="h-auto p-0" onClick={()=>setTab("settings")}>Réglages</Button> : sans eux, ces lignes n’apparaissent pas sur le faire-part.</span></p>}<p className="flex gap-3 text-sm leading-6"><Clock3 className="mt-1 size-4 shrink-0 text-stationery-gold" />Valider le domaine d’envoi des e-mails.</p><p className="flex gap-3 text-sm leading-6"><Clock3 className="mt-1 size-4 shrink-0 text-stationery-gold" />Ajouter le second compte administrateur.</p></div><Button variant="link" className="mt-5 px-0" onClick={()=>setTab("services")}>Voir les services →</Button></section>
        <section><h2 className="font-display text-3xl">Vos invitations</h2>{data.groups.map(group=><div key={group.id} className="mt-6 border-b pb-5"><p>{group.display_name}</p><p className="mt-2 text-sm text-muted-foreground">{data.guests.filter(g=>g.group_id===group.id).map(g=>g.name).join(" · ")}</p></div>)}<Button variant="link" className="mt-5 px-0" onClick={()=>setTab("groups")}>Voir les invités →</Button></section>
      </div>
    </>}
    {tab === "guests" && <section><div className="flex flex-wrap items-center justify-between gap-5"><h2 className="font-display text-3xl">Invités et groupes</h2><Input aria-label="Rechercher un invité" placeholder="Rechercher un invité" value={search} onChange={e=>setSearch(e.target.value)} className="h-11 max-w-xs" /></div><div className="mt-7 divide-y">{filtered.map(guest=><div key={guest.id} className="grid gap-2 py-5 sm:grid-cols-2"><p>{guest.name}</p><p className="text-sm text-muted-foreground">{data.groups.find(g=>g.id===guest.group_id)?.display_name}</p></div>)}{!filtered.length && <p className="py-6 text-sm text-muted-foreground">Aucun invité trouvé.</p>}</div></section>}
    {suiteTabs.includes(tab) && <AdminWeddingSuite key={tab} tab={tab} />}
    {tab === "services" && <section><h2 className="font-display text-3xl">Services et confidentialité</h2><p className="mt-3 text-sm text-muted-foreground">{postcard.sendingEnabled ? `Les e-mails aux invités partent de ${postcard.senderEmail}, après votre confirmation message par message.` : "Aucun e-mail ne part vers les invités : l’envoi réel se règle dans l’onglet Messages."}</p><div className="mt-7 divide-y">{services.map(service=><div key={service.name} className="flex flex-wrap items-start justify-between gap-4 py-6"><div><h3 className="font-medium">{service.name}</h3><p className="mt-2 max-w-lg text-sm leading-6 text-muted-foreground">{service.detail}</p></div><span className="flex items-center gap-2 text-sm text-muted-foreground">{service.ready ? <Check className="size-4 text-primary" />:service.name==="WhatsApp"?<Pause className="size-4" />:<Clock3 className="size-4 text-stationery-gold" />}{service.state}</span></div>)}</div><SpotifyCheck /></section>}
  </div>;
}