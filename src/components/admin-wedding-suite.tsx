import { useState,type FormEvent } from 'react';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import Papa from 'papaparse';
import { Plus,Save,Download,Eye,Link2,ShieldOff,Trash2,Send,Upload,Check,X,Armchair,Mail,Users,UsersRound,KeyRound,FileSpreadsheet,FileText,Images } from 'lucide-react';
import { PageHead,Panel } from './admin-panel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog,DialogContent,DialogTitle,DialogDescription } from '@/components/ui/dialog';
import { Field,Choice } from './wedding-fields';
import { InvitationPage } from './guest-invitation';
import { AddInvitation, InvitationLink } from './admin-invitation-create';
import { MessageManager } from './admin-messages';
import { SendingSetup } from './admin-sending';
import { ReplyDashboard, AuditLog } from './admin-replies';
import { SettingsManager } from './admin-settings';
import { ProgrammeManager } from './admin-programme';
import { TravelManager, DressCodeManager } from './admin-pages';
import { InvitationDesignManager } from './admin-invitation-design';
import { SeatingManager } from './admin-seating';
import { weddingManagement,manageWedding,type ManagementData,type ManageInput } from '@/lib/wedding.functions';
import { guestText } from '@/lib/wedding-rules';
import { downloadXlsx } from '@/lib/xlsx';
import { catererSheet,everythingSheets,repliesSheet,songsSheet } from '@/lib/exports';
import type { WeddingLocale } from '@/lib/wedding-copy';
// One spelling whatever the capitals and the accents.
const fold=(value:string)=>value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
const languageOptions=[{value:'fr',label:'Français'},{value:'en',label:'English'},{value:'ar',label:'لبناني · arabe'},{value:'ar-Latn',label:'Lebanese · latin'}];
// Every tab whose content is rendered here. The dashboard reads this list, so a tab added below cannot be left blank.
export const suiteTabs=['groups','settings','card','event','travel','dress','audit','replies','content','seating','photos','messages','exports'];
export function AdminWeddingSuite({tab}:{tab:string}) {
 const fetch=useServerFn(weddingManagement),save=useServerFn(manageWedding),cache=useQueryClient();
 const query=useQuery({queryKey:['wedding-management'],queryFn:()=>fetch()});
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[preview,setPreview]=useState('');
 const data=query.data;
 async function act(input:ManageInput){setBusy(true);setMessage('');try{await save({data:input});await cache.invalidateQueries({queryKey:['wedding-management']});await cache.invalidateQueries({queryKey:['admin-overview']});setMessage('Enregistré.');return true;}catch(e){setMessage(readableError(e));return false;}finally{setBusy(false);}}
 if(query.isPending)return <p role="status">Ouverture du carnet…</p>;
 if(query.error||!data)return <p role="alert" className="text-destructive">Impossible de charger ces informations.</p>;
 return <div>
 {message&&<p role="status" className="mb-6 border-l-2 border-stationery-gold pl-4 text-sm">{message}</p>}
 {tab==='groups'&&<GroupManager data={data} act={act} run={input=>save({data:input})} busy={busy} preview={setPreview}/>}
 {tab==='settings'&&<SettingsManager data={data} act={act} busy={busy}/>}
 {tab==='event'&&<ProgrammeManager data={data} act={act} busy={busy}/>}{tab==='card'&&<InvitationDesignManager data={data} act={act} busy={busy}/>}{tab==='travel'&&<TravelManager data={data} act={act} busy={busy}/>}{tab==='dress'&&<DressCodeManager data={data} act={act} busy={busy}/>}
 {tab==='audit'&&<AuditLog data={data}/>}
 {tab==='replies'&&<ReplyDashboard data={data} preview={setPreview}/>}
 {tab==='content'&&<ContentManager data={data} act={act} busy={busy}/>}
 {tab==='seating'&&<SeatingManager data={data} act={act} busy={busy}/>}
 {tab==='photos'&&<PhotoManager data={data} act={act} busy={busy}/>}
 {tab==='messages'&&<><MessageManager data={data}/><div className="admin-panel-stack mt-6"><SendingSetup data={data} act={act} busy={busy} refresh={()=>cache.invalidateQueries({queryKey:['wedding-management']})}/></div></>}
 {tab==='exports'&&<Exports data={data}/>}
 <Dialog open={!!preview} onOpenChange={open=>{if(!open)setPreview('');}}><DialogContent className="max-h-[90svh] w-[calc(100%-2rem)] max-w-6xl overflow-y-auto p-0"><DialogTitle className="px-6 pt-6">Aperçu de l’invitation</DialogTitle><DialogDescription className="px-6">Les sections non publiées restent masquées.</DialogDescription>{preview&&<InvitationPage groupId={preview}/>}</DialogContent></Dialog>
 </div>;
}
// A refused value comes back as a technical list; say what is wrong in plain words.
function readableError(error:unknown){const text=error instanceof Error?error.message:'';if(!text.trim().startsWith('['))return text||'Impossible d’enregistrer.';try{const issues=JSON.parse(text) as {message?:string;code?:string;maximum?:number}[];return 'Valeur refusée : '+issues.map(i=>i.code==='too_big'&&i.maximum?`texte trop long (${i.maximum} caractères maximum)`:i.message??'valeur invalide').join(' ; ')+'.';}catch{return 'Impossible d’enregistrer.';}}
type Action=ManageInput;
type Act=(input:Action)=>Promise<boolean>;
type Run=(input:Action)=>Promise<{saved:boolean;id?:string}>;
type ImportRow={id:string;group:string;name:string;email:string;locale:WeddingLocale;slots:number;newGroup:boolean;error:string};
function GroupManager({data,act,run,busy,preview}:{data:ManagementData;act:Act;run:Run;busy:boolean;preview:(id:string)=>void}) {
 const cache=useQueryClient();
 const [linkRecipient,setLinkRecipient]=useState('');
 async function refresh(){await cache.invalidateQueries({queryKey:['wedding-management']});await cache.invalidateQueries({queryKey:['admin-overview']});}
 const [selected,setSelected]=useState(data.groups[0]?.id??''),[search,setSearch]=useState(''),[guestSearch,setGuestSearch]=useState('');
 // A group is found by its own name, or by the name of one of its guests; both searches ignore capitals and accents.
 const wantedGroup=fold(search),wantedGuest=fold(guestSearch);
 const found=data.groups.map(g=>({group:g,hits:wantedGuest?data.guests.filter(x=>x.group_id===g.id&&fold(x.name).includes(wantedGuest)).map(x=>x.name):[]})).filter(({group:g,hits})=>fold(g.display_name).includes(wantedGroup)&&(!wantedGuest||hits.length>0));
 function findGuest(value:string){setGuestSearch(value);const wanted=fold(value);if(!wanted)return;const first=data.groups.find(g=>fold(g.display_name).includes(wantedGroup)&&data.guests.some(x=>x.group_id===g.id&&fold(x.name).includes(wanted)));
  // The group shown follows the search: the first one where that guest is found.
  if(first&&!data.guests.some(x=>x.group_id===selected&&fold(x.name).includes(wanted)))setSelected(first.id);}
 const [mode,setMode]=useState<'group'|'guest'|'recipient'|null>(null),[editId,setEditId]=useState('');
 const [name,setName]=useState(''),[email,setEmail]=useState(''),[slots,setSlots]=useState('0'),[slot,setSlot]=useState('1'),[locale,setLocale]=useState<WeddingLocale>('fr'),[events,setEvents]=useState<string[]>([]),[message,setMessage]=useState('');
 const group=data.groups.find(g=>g.id===selected);
 const activeRecipient=data.recipients.find(r=>r.id===linkRecipient);
 const [importRows,setImportRows]=useState<ImportRow[]>([]),[importBusy,setImportBusy]=useState(false);
 function open(kind:'group'|'guest'|'recipient',id='') {setMode(kind);setEditId(id);setMessage('');setName('');setEmail('');setLocale('fr');setSlots('0');setSlot('1');setEvents(data.events.map(e=>e.id));if(kind==='group'&&id){const g=data.groups.find(g=>g.id===id);if(g){setName(g.display_name);setSlots(String(g.plus_one_slots));setLocale(g.preferred_language as WeddingLocale);}}if(kind==='guest'&&id){const g=data.guests.find(g=>g.id===id);if(g){setName(g.name);setEvents(data.eligibility.filter(e=>e.guest_id===id).map(e=>e.event_id));}}if(kind==='recipient'&&!id&&group){setLocale(group.preferred_language as WeddingLocale);
   // A new recipient is one of the group's guests: the first who does not sign in yet, with the address they gave.
   const taken=data.recipients.filter(r=>r.group_id===group.id&&!r.revoked_at).map(r=>fold(r.name));const first=data.guests.find(g=>g.group_id===group.id&&!g.is_plus_one&&!taken.includes(fold(g.name)));if(first){setName(first.name);setEmail(first.email);}
   // The access number offered is the one still free.
   const used=data.recipients.filter(r=>r.group_id===group.id).map(r=>r.recipient_slot);setSlot(String([1,2].find(n=>!used.includes(n))??1));}if(kind==='recipient'&&id){const r=data.recipients.find(r=>r.id===id);if(r){setName(r.name);setEmail(r.sign_in_email);setSlot(String(r.recipient_slot));setLocale(r.preferred_language as WeddingLocale);}}}
 async function submit(e:FormEvent){e.preventDefault();let input:Action;if(mode==='group')input={kind:'group',name,slots:Number(slots),locale,...(editId?{id:editId}:{})};else if(mode==='guest')input={kind:'guest',groupId:selected,name,events,...(editId?{id:editId}:{})};else input={kind:'recipient',groupId:selected,name,email,slot:Number(slot),locale,...(editId?{id:editId}:{})};if(await act(input))setMode(null);}
 // The people a recipient is chosen among: the guests of the group shown. A recipient recorded under a name
 // that is no guest's keeps that name until another is chosen.
 const members=data.guests.filter(g=>g.group_id===selected&&!g.is_plus_one);
 const recipientChoice=members.find(g=>fold(g.name)===fold(name))?.id??(name?'__current':'');
 const recipientOptions=[...members.map(g=>({value:g.id,label:g.name})),...(recipientChoice==='__current'?[{value:'__current',label:`${name} (pas dans les invités du groupe)`}]:[])];
 function chooseRecipient(id:string){const guest=members.find(g=>g.id===id);if(!guest)return;setName(guest.name);if(guest.email)setEmail(guest.email);}
 function link(id:string){setLinkRecipient(id);}
 // Columns: group, name, then optional id (to update a guest and keep their replies),
 // email (makes this person an access recipient), language and plus_ones (new groups only).
 async function importFile(file:File|undefined){
  if(!file)return;
  const parsed=Papa.parse<Record<string,string>>(await file.text(),{header:true,skipEmptyLines:true,transformHeader:h=>h.trim().toLowerCase()});
  const seen=new Set<string>(),emails=new Set<string>(),recipientsPerGroup=new Map<string,number>();
  const rows=parsed.data.map(r=>{
   const g=String(r['group']??'').trim(),n=String(r['name']??'').trim(),id=String(r['id']??'').trim(),email=String(r['email']??'').trim().toLowerCase(),language=String(r['language']??'').trim(),slots=Number(String(r['plus_ones']??'').trim()||0);
   const existing=data.groups.find(x=>x.display_name.toLowerCase()===g.toLowerCase());
   const locale:WeddingLocale=language==='en'||language==='ar'||language==='ar-Latn'?language:'fr';
   const key=`${g.toLowerCase()}|${n.toLowerCase()}`;
   const holders=(recipientsPerGroup.get(g.toLowerCase())??(existing?data.recipients.filter(x=>x.group_id===existing.id).length:0))+(email?1:0);
   let error='';
   if(!g||!n)error='Colonnes group et name requises';
   else if(seen.has(key))error='Doublon dans le fichier';
   else if(id&&!data.guests.some(x=>x.id===id))error='Identifiant inconnu';
   else if(!id&&data.guests.some(x=>x.name.toLowerCase()===n.toLowerCase()))error='Doublon probable : renseigner id pour une mise à jour';
   else if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))error='Adresse e-mail invalide';
   else if(email&&(emails.has(email)||data.recipients.some(x=>x.sign_in_email.toLowerCase()===email)))error='Cette adresse possède déjà un accès';
   else if(email&&holders>2)error='Deux destinataires maximum par groupe';
   else if(!Number.isInteger(slots)||slots<0||slots>10)error='plus_ones doit être un nombre de 0 à 10';
   seen.add(key);if(email&&!error){emails.add(email);recipientsPerGroup.set(g.toLowerCase(),holders);}
   return {id,group:g,name:n,email,locale,slots,newGroup:!existing,error};
  });
  setImportRows(rows);
 }
 async function applyImport(){
  setImportBusy(true);
  try{
   const groupIds=new Map(data.groups.map(g=>[g.display_name.toLowerCase(),g.id]));
   const used=new Map<string,number[]>();
   for(const r of importRows){
    let groupId=groupIds.get(r.group.toLowerCase());
    if(!groupId){groupId=(await run({kind:'group',name:r.group,locale:r.locale,slots:r.slots})).id;if(!groupId)throw new Error(`Le groupe ${r.group} n’a pas pu être créé.`);groupIds.set(r.group.toLowerCase(),groupId);}
    // An updated guest keeps the events already chosen; a new guest starts with every event.
    const events=r.id?data.eligibility.filter(e=>e.guest_id===r.id).map(e=>e.event_id):data.events.map(e=>e.id);
    await run({kind:'guest',groupId,name:r.name,events,...(r.id?{id:r.id}:{})});
    if(r.email){
     const taken=used.get(groupId)??data.recipients.filter(x=>x.group_id===groupId).map(x=>x.recipient_slot);
     const slot=[1,2].find(n=>!taken.includes(n));
     if(!slot)throw new Error(`Le groupe ${r.group} possède déjà deux destinataires.`);
     await run({kind:'recipient',groupId,name:r.name,email:r.email,slot,locale:r.locale});
     used.set(groupId,[...taken,slot]);
    }
   }
   setImportRows([]);setMessage('Import terminé ; les réponses et chansons existantes ont été conservées.');
  }catch(e){setMessage(e instanceof Error?e.message:'Import impossible.');}
  finally{await refresh();setImportBusy(false);}
 }
 return <section><PageHead title="Invités et invitations" note={`${data.groups.length} groupe(s) · ${data.guests.filter(g=>!g.is_plus_one).length} personne(s) invitée(s)`}><Button variant="outline" onClick={()=>document.getElementById('guest-csv')?.click()}><Upload/>Importer CSV</Button><Button variant="outline" onClick={()=>open('group')}><Plus/>Groupe</Button><AddInvitation data={data} onCreated={async value=>{await refresh();setSelected(value.groupId);setLinkRecipient(value.recipientId);}}/></PageHead><input id="guest-csv" type="file" accept=".csv,text/csv" className="hidden" onChange={e=>{void importFile(e.target.files?.[0]);e.target.value='';}}/>
 <div className="admin-split"><Panel title="Groupes" icon={Users}><Input type="search" placeholder="Rechercher un groupe" aria-label="Rechercher un groupe" value={search} onChange={e=>setSearch(e.target.value)} className="mb-2"/><Input type="search" placeholder="Rechercher un invité" aria-label="Rechercher un invité" value={guestSearch} onChange={e=>findGuest(e.target.value)} className="mb-4"/>{!data.groups.length&&<p className="admin-empty">Aucun invité pour le moment.</p>}{!!data.groups.length&&!found.length&&<p className="admin-empty">Aucun groupe ne correspond à cette recherche.</p>}<div className="space-y-1">{found.map(({group:g,hits})=><Button key={g.id} variant={selected===g.id?'secondary':'ghost'} className="h-auto min-h-11 w-full justify-start whitespace-normal text-left" onClick={()=>setSelected(g.id)}><span><span className="block">{g.display_name}</span>{hits.length>0&&<span className="block text-xs font-normal text-muted-foreground">{hits.join(', ')}</span>}</span></Button>)}</div></Panel><div className="admin-panel-stack">{!group&&!!data.groups.length&&<p className="admin-empty">Choisissez un groupe dans la liste.</p>}{group&&<><Panel title={group.display_name} icon={UsersRound} aside={<><Button size="icon" variant="ghost" title="Aperçu invité" aria-label="Aperçu invité" onClick={()=>preview(group.id)}><Eye/></Button><Button variant="outline" onClick={()=>open('group',group.id)}>Modifier</Button></>}><div className="mb-5 flex flex-wrap items-center justify-between gap-4"><p className="text-sm text-muted-foreground">{group.plus_one_slots} place(s) supplémentaire(s)</p><div className="flex items-center gap-3 text-sm"><span>Langue des invitations</span><div className="w-48"><Choice label="Langue des invitations de ce groupe" value={group.preferred_language} onChange={v=>{if(v!==group.preferred_language)void act({kind:'group',id:group.id,name:group.display_name,slots:group.plus_one_slots,locale:v as WeddingLocale});}} options={languageOptions}/></div></div></div><ul className="admin-rows border-t">{data.guests.filter(g=>g.group_id===group.id).map(g=><li key={g.id}><div className="admin-row-text"><p className="admin-row-name">{g.name}</p>{(g.email||g.whatsapp)&&<p dir="ltr" className="mt-1 break-all text-xs text-muted-foreground">{[g.email,g.whatsapp].filter(Boolean).join(' · ')}</p>}<p className="mt-1 text-xs text-muted-foreground">{data.eligibility.filter(e=>e.guest_id===g.id).map(e=>guestText(data.events.find(v=>v.id===e.event_id)?.name,'fr')).join(' · ')}</p></div><div className="flex gap-1"><Button variant="ghost" onClick={()=>open('guest',g.id)}>Modifier</Button><Button variant="ghost" size="icon" className="text-destructive" title="Supprimer cet invité et ses données" aria-label={`Supprimer ${g.name}`} onClick={()=>{if(window.confirm(`Supprimer ${g.name}, ses réponses, ses chansons et sa place ? Cette action est définitive.`))void act({kind:'deleteGuest',id:g.id});}}><Trash2/></Button></div></li>)}</ul><Button variant="outline" className="mt-4" onClick={()=>open('guest')}><Plus/>Invité</Button></Panel><Panel title="Destinataires d’accès" icon={KeyRound} note="Les personnes qui se connectent au nom du groupe : deux au plus. Leur adresse de connexion reçoit le lien d’invitation."><ul className="admin-rows border-t">{data.recipients.filter(r=>r.group_id===group.id).map(r=><li key={r.id}><div className="admin-row-text"><p className="admin-row-name">{r.name}</p><p className="admin-row-detail break-all">{r.sign_in_email} · {r.revoked_at?'Révoqué':r.user_id?`Accès ${r.recipient_slot} · Prêt`:'Lien à préparer'}</p></div><div className="flex flex-wrap gap-1"><Button variant="ghost" onClick={()=>open('recipient',r.id)}>Modifier</Button><Button variant="ghost" size="icon" title="Lien d’invitation" aria-label="Lien d’invitation" onClick={()=>link(r.id)}><Link2/></Button><Button variant="ghost" size="icon" title="Révoquer cet accès" aria-label="Révoquer cet accès" onClick={()=>{if(window.confirm(`Révoquer l’accès de ${r.name} ?`))void act({kind:'revoke',id:r.id});}}><ShieldOff/></Button></div></li>)}</ul><Button variant="outline" className="mt-4" disabled={data.recipients.filter(r=>r.group_id===group.id).length>=2} onClick={()=>open('recipient')}><Plus/>Destinataire</Button></Panel><div><Button variant="ghost" className="text-destructive" onClick={()=>{if(window.confirm('Supprimer ce groupe et ses réponses ? Cette action est définitive.'))void act({kind:'deleteGroup',id:group.id});}}><Trash2/>Supprimer le groupe</Button></div></>}</div></div>{message&&<p role="status" className="mt-6 text-sm">{message}</p>}
 {activeRecipient&&<InvitationLink key={linkRecipient} recipient={activeRecipient} onClose={()=>setLinkRecipient('')} onIssued={refresh}/>}
 <Dialog open={!!mode} onOpenChange={v=>{if(!v)setMode(null);}}><DialogContent><DialogTitle>{editId?'Modifier':'Ajouter'} {mode==='group'?'un groupe':mode==='guest'?'un invité':'un destinataire'}</DialogTitle><DialogDescription>{mode==='recipient'?'Le destinataire est l’un des invités du groupe : il se connecte et répond au nom du groupe. Deux destinataires maximum par groupe.':'Le groupe conserve ses réponses.'}</DialogDescription><form onSubmit={submit} className="space-y-5">{mode==='recipient'?<><Field label="Invité du groupe"><Choice label="Invité du groupe" placeholder="Choisir un invité" value={recipientChoice} onChange={chooseRecipient} options={recipientOptions}/></Field>{!members.length&&<p role="alert" className="text-sm text-destructive">Ce groupe n’a pas encore d’invité : ajoutez-en un, puis choisissez-le comme destinataire.</p>}</>:<Field label="Nom"><Input value={name} onChange={e=>setName(e.target.value)} required/></Field>}{mode==='group'&&<Field label="Places supplémentaires accordées"><Input type="number" min={0} max={10} value={slots} onChange={e=>setSlots(e.target.value)} required/></Field>}{mode==='recipient'&&<><Field label="Adresse de connexion"><Input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></Field><Choice label="Numéro d’accès" value={slot} onChange={setSlot} options={[{value:'1',label:'Accès 1'},{value:'2',label:'Accès 2'}]}/></>}{mode!=='guest'&&<Choice label="Langue" value={locale} onChange={v=>setLocale(v as WeddingLocale)} options={languageOptions}/>}{mode==='guest'&&<fieldset className="space-y-3"><legend className="mb-3 text-sm">Réponses demandées à cet invité</legend>{data.events.filter(e=>e.published).map(e=><label key={e.id} className="flex items-center gap-3 text-sm"><Checkbox checked={events.includes(e.id)} onCheckedChange={v=>setEvents(old=>v?[...old,e.id]:old.filter(id=>id!==e.id))}/>{guestText(e.name,'fr')}</label>)}{!data.events.some(e=>e.published)&&<p className="text-xs text-muted-foreground">Aucun moment du programme ne demande encore de réponse.</p>}</fieldset>}<Button disabled={busy||(mode==='recipient'&&!name)}><Save/>Enregistrer</Button></form></DialogContent></Dialog>
 <Dialog open={!!importRows.length} onOpenChange={v=>{if(!v)setImportRows([]);}}><DialogContent className="max-h-[85svh] max-w-3xl overflow-y-auto"><DialogTitle>Aperçu de l’import</DialogTitle><DialogDescription>Colonnes CSV : group, name, puis en option id, email, language, plus_ones. Un groupe absent est créé. Un id met à jour l’invité en conservant ses réponses et chansons. Une adresse e-mail fait de la personne un destinataire d’accès.</DialogDescription><div className="divide-y">{importRows.map((r,i)=><div key={i} className="py-3 text-sm"><p>{r.group}{r.newGroup?' (nouveau groupe)':''} · {r.name} · {r.id?'Mise à jour':'Nouvel invité'}{r.email?` · accès : ${r.email}`:''}</p>{r.error&&<p className="text-destructive">{r.error}</p>}</div>)}</div><Button disabled={importBusy||importRows.some(r=>!!r.error)} onClick={applyImport}><Check/>Confirmer l’import</Button></DialogContent></Dialog>
 </section>;
}
function ContentManager({data,act,busy}:{data:ManagementData;act:Act;busy:boolean}) {
 // What is left here: the pages written as free text (questions, registry, privacy notice). "Travel and stay" has its
 // own tab, and the old welcome text is shown nowhere any more: neither is offered.
 const sections=data.sections.filter(s=>s.slug!=='travel'&&s.slug!=='welcome');
 const [id,setId]=useState(sections[0]?.id??''),[locale,setLocale]=useState<WeddingLocale>('fr');
 const section=sections.find(s=>s.id===id);
 const [title,setTitle]=useState(''),[body,setBody]=useState(''),[published,setPublished]=useState(false);
 const [loaded,setLoaded]=useState('');
 const key=`${id}-${locale}`;
 if(section&&loaded!==key){setLoaded(key);setTitle(guestText(section.title,locale,''));setBody(guestText(section.body,locale,''));setPublished(section.published);}
 async function submit(e:FormEvent){e.preventDefault();if(!section)return;const titles=Object.fromEntries(languageOptions.map(l=>[l.value,guestText(section.title,l.value,'')])) as Record<WeddingLocale,string>;const bodies=Object.fromEntries(languageOptions.map(l=>[l.value,guestText(section.body,l.value,'')])) as Record<WeddingLocale,string>;titles[locale]=title;bodies[locale]=body;await act({kind:'section',id,title:titles,body:bodies,published});}
 return <section className="max-w-4xl"><PageHead title="Autres pages" note="Les pages en texte libre de l’espace invité : chacune publiée devient une entrée de son menu, et « Confidentialité » un lien en bas de page. Le programme, l’invitation, « Venir et séjourner » et « Dress code » se modifient dans leurs propres pages."/><Panel title="Texte de la page" icon={FileText}><div className="mb-7 grid gap-3 sm:grid-cols-2"><Choice value={id} onChange={setId} label="Section" options={sections.map(s=>({value:s.id,label:guestText(s.title,'fr')}))}/><Choice value={locale} onChange={v=>setLocale(v as WeddingLocale)} label="Langue du texte" options={languageOptions}/></div>{section&&<form onSubmit={submit} className="space-y-5"><p className="text-xs text-muted-foreground">Traductions proposées : brouillons à relire. Une traduction absente reprend la langue par défaut.</p><Field label="Titre"><Input value={title} onChange={e=>setTitle(e.target.value)} dir={locale==='ar'?'rtl':'ltr'}/></Field><Field label="Texte"><Textarea className="min-h-64" value={body} onChange={e=>setBody(e.target.value)} dir={locale==='ar'?'rtl':'ltr'}/></Field><label className="flex items-center gap-3 text-sm"><Checkbox checked={published} onCheckedChange={v=>setPublished(v===true)}/>Publier cette section pour les invités</label><Button disabled={busy}><Save/>Enregistrer</Button></form>}{!section&&<p className="admin-empty">Aucune page en texte libre pour le moment.</p>}</Panel></section>;
}
function PhotoManager({data,act,busy}:{data:ManagementData;act:Act;busy:boolean}) {
 const [filter,setFilter]=useState('awaiting');
 return <section><PageHead title="Souvenirs des invités" note="Les photos et les mots déposés par les invités paraissent dans leur espace une fois approuvés ici."><div className="w-52"><Choice label="État des photos" value={filter} onChange={setFilter} options={[{value:'awaiting',label:'À approuver'},{value:'approved',label:'Approuvées'},{value:'rejected',label:'Non publiées'},{value:'all',label:'Toutes'}]}/></div></PageHead><Panel title="Photos et mots" icon={Images}><div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-3">{data.photos.filter(p=>filter==='all'||p.state===filter).map(p=><figure key={p.id}>{p.storage_path.startsWith('notes/')?<blockquote className="memory-note">{p.caption}</blockquote>:<img src={p.url} alt={p.caption} className="aspect-[4/3] w-full rounded-sm object-cover"/>}<figcaption className="mt-3 text-sm">{p.storage_path.startsWith('notes/')?'':p.caption}<span className="mt-1 block text-muted-foreground">{data.groups.find(g=>g.id===p.group_id)?.display_name}</span></figcaption><div className="mt-3 flex gap-2"><Button variant="outline" disabled={busy} onClick={()=>act({kind:'photo',id:p.id,state:'approved'})}><Check/>Approuver</Button><Button variant="ghost" disabled={busy} onClick={()=>act({kind:'photo',id:p.id,state:'rejected'})}><X/>Refuser</Button></div></figure>)}</div>{!data.photos.some(p=>filter==='all'||p.state===filter)&&<p className="admin-empty">Aucune photo dans cette sélection.</p>}</Panel></section>;
}
function Exports({data}:{data:ManagementData}) {
 // Every export is an Excel workbook, written in the browser from what this page already holds.
 const exports=[
  {title:'Traiteur',description:'Une ligne par invité : groupe, table, message du groupe, présence, une colonne par plat (1 pour le plat choisi) et besoins alimentaires',action:()=>downloadXlsx('traiteur.xlsx',[catererSheet(data)])},
  {title:'Réponses invités',description:'Une ligne par invité : groupe, table, et Oui ou Non pour chaque moment qui demande une réponse',action:()=>downloadXlsx('reponses-invites.xlsx',[repliesSheet(data)])},
  {title:'Chansons',description:'Titres, artistes, liens et nombre de promesses',action:()=>downloadXlsx('chansons.xlsx',[songsSheet(data)])},
  {title:'Toutes les données',description:'Une feuille par liste : groupes, invités, réponses, chansons, coordonnées, placement, messages et journal · sans lien d’accès ni adresse de fichier privé',action:()=>downloadXlsx('mariage-export.xlsx',everythingSheets(data))},
 ];
 return <section><PageHead title="Exports privés" note="Chaque fichier est écrit sur votre appareil à partir de ce que cette page contient déjà : rien n’est envoyé ailleurs."/><Panel title="Fichiers Excel (.xlsx)" icon={FileSpreadsheet} flush><ul className="admin-rows">{exports.map(item=><li key={item.title}><div className="admin-row-text"><p className="admin-row-name">{item.title}</p><p className="admin-row-detail">{item.description}</p></div><Button variant="outline" onClick={item.action} aria-label={`Télécharger : ${item.title}`}><Download/>Télécharger</Button></li>)}</ul></Panel></section>;
}
