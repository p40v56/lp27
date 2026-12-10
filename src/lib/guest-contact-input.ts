import { z } from 'zod';
import { normalizeContact } from './wedding-rules';
export const guestContactInput=z.object({guestId:z.string().uuid(),firstName:z.string().trim().min(1).max(100),lastName:z.string().trim().min(1).max(100),email:z.string().trim().max(254),whatsapp:z.string().trim().max(40),consent:z.boolean()}).superRefine((d,c)=>{if(!d.email&&!d.whatsapp)c.addIssue({code:'custom',message:'E-mail ou WhatsApp requis.'});for(const channel of ['email','whatsapp'] as const)if(d[channel])try{normalizeContact(channel,d[channel]);}catch{c.addIssue({code:'custom',path:[channel],message:'Coordonnée invalide.'});}if(d.whatsapp&&!d.consent)c.addIssue({code:'custom',path:['consent'],message:'Accord du propriétaire requis.'});});
export function availableCompanionSlots<T extends {id:string;slot:number;state:string}>(slots:T[],allocated:number){return slots.filter(s=>s.slot<=allocated&&s.state!=='registered');}
/** True when both ways to write to a person are given: what a guest must give for each person. */
export const bothContacts=(d:{email:string;whatsapp:string})=>!!d.email.trim()&&!!d.whatsapp.trim();
