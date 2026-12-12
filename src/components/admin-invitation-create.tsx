import { useState, type FormEvent } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Plus, Link2, Copy, Mail, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Field, Choice } from './wedding-fields';
import { createGuestInvitation, issueInvitation, type ManagementData } from '@/lib/wedding.functions';
import { guestText } from '@/lib/wedding-rules';
import type { WeddingLocale } from '@/lib/wedding-copy';

const languages=[{value:'fr',label:'Français'},{value:'en',label:'English'},{value:'ar',label:'لبناني · arabe'}];

export function AddInvitation({data,onCreated}:{data:ManagementData;onCreated:(value:{groupId:string;recipientId:string})=>Promise<void>}) {
 const create=useServerFn(createGuestInvitation);
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [name,setName]=useState(''),[email,setEmail]=useState(''),[whatsapp,setWhatsapp]=useState(''),[consent,setConsent]=useState(false),[groupId,setGroupId]=useState('new'),[groupName,setGroupName]=useState('');
 const [locale,setLocale]=useState<WeddingLocale>('fr'),[companions,setCompanions]=useState(''),[slots,setSlots]=useState('0'),[events,setEvents]=useState<string[]>([]);
 // Only the moments that ask for a reply are offered; with none yet, the guest is asked as soon as one does.
 const offered=data.events.filter(e=>e.published);
 function start(){setName('');setEmail('');setWhatsapp('');setConsent(false);setGroupId('new');setGroupName('');setLocale('fr');setCompanions('');setSlots('0');setEvents((offered.length?offered:data.events).map(e=>e.id));setMessage('');setOpen(true);}
 async function submit(event:FormEvent){event.preventDefault();setBusy(true);setMessage('');try{
   const result=await create({data:{groupId:groupId==='new'?null:groupId,groupName:groupName.trim()||name,name,email,locale,companions:companions.split('\n').map(v=>v.trim()).filter(Boolean),events,slots:Number(slots),whatsapp:whatsapp.trim(),consent:true}});
   setOpen(false);await onCreated(result);
 }catch(error){setMessage(error instanceof Error?error.message:'Impossible d’ajouter cet invité.');}finally{setBusy(false);}}
 return <><Button onClick={start}><Plus/>Ajouter une famille</Button><Dialog open={open} onOpenChange={value=>{if(!busy)setOpen(value);}}><DialogContent className="max-h-[90svh] overflow-y-auto"><DialogTitle>Ajouter une famille</DialogTitle><DialogDescription>Le chef de famille reçoit les messages pour les personnes de son groupe qui n’ont pas donné leurs coordonnées. Chaque invité peut ouvrir et modifier l’invitation du groupe.</DialogDescription><form onSubmit={submit} className="space-y-5">
 <Field label="Chef de famille (prénom et nom)"><Input required value={name} onChange={e=>setName(e.target.value)} maxLength={200}/></Field>
 <Field label="E-mail du chef de famille"><Input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} maxLength={254}/></Field>
 <Field label="Numéro WhatsApp du chef de famille"><Input type="tel" dir="ltr" required placeholder="+33 6 12 34 56 78" value={whatsapp} onChange={e=>setWhatsapp(e.target.value)} maxLength={40}/></Field>
 <label className="flex items-start gap-3 text-sm"><Checkbox className="mt-0.5" checked={consent} onCheckedChange={v=>setConsent(v===true)}/><span>Cette personne a accepté de recevoir les messages du mariage sur WhatsApp</span></label>
 <Choice label="Groupe d’invitation" value={groupId} onChange={value=>{setGroupId(value);const chosen=data.groups.find(g=>g.id===value);if(chosen)setLocale(chosen.preferred_language as WeddingLocale);}} options={[{value:'new',label:'Nouveau groupe'},...data.groups.filter(g=>!data.recipients.some(r=>r.group_id===g.id)).map(g=>({value:g.id,label:`${g.display_name} (sans chef de famille)`}))]}/>
 {groupId==='new'&&<Field label="Nom du groupe"><Input value={groupName} onChange={e=>setGroupName(e.target.value)} placeholder={name} maxLength={200}/></Field>}
 <Choice label="Langue préférée du groupe et de l’invitation" value={locale} onChange={value=>setLocale(value as WeddingLocale)} options={languages}/>
 <Field label="Autres personnes invitées dans ce groupe"><Textarea value={companions} onChange={e=>setCompanions(e.target.value)} placeholder="Un nom par ligne"/></Field>
 {groupId==='new'&&<Field label="Places supplémentaires accordées"><Input type="number" min={0} max={10} required value={slots} onChange={e=>setSlots(e.target.value)}/></Field>}
 {offered.length?<fieldset className="space-y-3"><legend className="mb-3 text-sm">Réponses demandées à ces invités</legend>{offered.map(e=><label key={e.id} className="flex items-center gap-3 text-sm"><Checkbox checked={events.includes(e.id)} onCheckedChange={v=>setEvents(old=>v===true?[...old,e.id]:old.filter(id=>id!==e.id))}/>{guestText(e.name,'fr')}</label>)}</fieldset>:<p className="text-xs text-muted-foreground">Aucun moment du programme ne demande encore de réponse. Ces invités seront interrogés dès qu’un moment la demandera.</p>}
 {message&&<p role="alert" className="text-sm text-destructive">{message}</p>}
 <Button disabled={busy||!events.length||!consent} className="w-full"><Link2/>{busy?'Ajout en cours…':'Ajouter et préparer le lien'}</Button>
 </form></DialogContent></Dialog></>;
}

type Recipient=ManagementData['recipients'][number];
export function InvitationLink({recipient,onClose,onIssued}:{recipient:Recipient;onClose:()=>void;onIssued:()=>Promise<void>}) {
 const issue=useServerFn(issueInvitation);
 const [url,setUrl]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[copied,setCopied]=useState(false);
 async function generate(){setBusy(true);setMessage('');try{const {path}=await issue({data:{id:recipient.id}});setUrl(`${window.location.origin}/${path}`);await onIssued();}catch(error){setMessage(error instanceof Error?error.message:'Lien indisponible.');}finally{setBusy(false);}}
 async function copy(){try{await navigator.clipboard.writeText(url);setCopied(true);setMessage('Lien personnel copié.');}catch{setMessage('La copie automatique est indisponible. Sélectionnez et copiez le lien ci-dessus.');}}
 const mail={fr:{subject:'Votre invitation privée',body:`Bonjour ${recipient.name},\n\nVoici votre lien personnel d’invitation :\n${url}\n\nMerci de ne pas le transmettre.`},en:{subject:'Your private invitation',body:`Hello ${recipient.name},\n\nHere is your personal invitation link:\n${url}\n\nPlease do not forward it.`},ar:{subject:'دعوتك الخاصة',body:`مرحبا ${recipient.name}،\n\nهيدا رابط دعوتك الخاص:\n${url}\n\nما تبعته لحدا تاني.`}};
 const text=mail[recipient.preferred_language as WeddingLocale]??mail.fr;
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose();}}><DialogContent><DialogTitle>Invitation de {recipient.name}</DialogTitle><DialogDescription className="break-all">{recipient.sign_in_email}</DialogDescription>{!url?<><p className="text-sm leading-6 text-muted-foreground">Ce lien ouvre l’invitation du groupe sans connexion. Un nouveau lien remplace le précédent, qui cesse de fonctionner.</p><Button onClick={generate} disabled={busy}><Link2/>{busy?'Préparation…':recipient.user_id?'Créer un nouveau lien':'Créer le lien personnel'}</Button></>:<><Field label="Lien personnel"><Input readOnly value={url} dir="ltr" onFocus={e=>e.target.select()}/></Field><div className="flex flex-wrap gap-3"><Button onClick={copy}>{copied?<Check/>:<Copy/>}Copier le lien</Button><Button asChild variant="outline"><a href={`mailto:${recipient.sign_in_email}?subject=${encodeURIComponent(text.subject)}&body=${encodeURIComponent(text.body)}`}><Mail/>Préparer l’e-mail</a></Button></div><p className="text-sm text-muted-foreground">Aucun e-mail envoyé automatiquement. Le lien personnel reste confidentiel.</p></>}{message&&<p role="status" className="text-sm">{message}</p>}</DialogContent></Dialog>;
}