import { describe,it,expect } from 'vitest';
import { bothContacts,guestContactInput,availableCompanionSlots } from '@/lib/guest-contact-input';
const person={guestId:'11111111-1111-4111-8111-111111111111',firstName:'Jane',lastName:'Doe',email:'',whatsapp:'',consent:false};
describe('Required guest contact channels',()=>{
 it('rejects no email and no WhatsApp',()=>expect(guestContactInput.safeParse(person).success).toBe(false));
 it('accepts email only',()=>expect(guestContactInput.safeParse({...person,email:'jane@example.com'}).success).toBe(true));
 it('accepts WhatsApp only with recorded consent',()=>expect(guestContactInput.safeParse({...person,whatsapp:'+33612345678',consent:true}).success).toBe(true));
 it('tells when both ways to write to a person are given, which a guest must do',()=>{expect(bothContacts({email:'jane@example.com',whatsapp:'+33612345678'})).toBe(true);expect(bothContacts({email:'jane@example.com',whatsapp:' '})).toBe(false);expect(bothContacts({email:'',whatsapp:'+33612345678'})).toBe(false);});
 it('rejects WhatsApp without consent',()=>expect(guestContactInput.safeParse({...person,whatsapp:'+33612345678'}).success).toBe(false));
 it('never offers a companion beyond allocated places',()=>expect(availableCompanionSlots([{id:'1',slot:1,state:'registered'},{id:'2',slot:2,state:'unanswered'},{id:'3',slot:3,state:'unanswered'}],2).map(s=>s.id)).toEqual(['2']));
});
