import { describe, expect, it } from 'vitest';
import { invitationInput, recipientIdentityChanged } from '@/lib/invitation-input';

const input={groupId:null,groupName:'Famille Test',name:'Camille Test',email:' Camille@example.com ',locale:'fr',companions:['Alex Test'],events:['10000000-0000-4000-8000-000000000001'],slots:1,whatsapp:' +33 6 12 34 56 78 ',consent:true};
describe('Guest invitation creation',()=>{
 it('requires a sign-in email for the invitation recipient',()=>{expect(invitationInput.safeParse({...input,email:''}).success).toBe(false);});
 it('normalizes the access email',()=>{expect(invitationInput.parse(input).email).toBe('camille@example.com');});
 it('requires an event for a new guest',()=>{expect(invitationInput.safeParse({...input,events:[]}).success).toBe(false);});
 it('requires a group name only when creating a group',()=>{expect(invitationInput.safeParse({...input,groupName:''}).success).toBe(false);expect(invitationInput.safeParse({...input,groupName:'',groupId:'10000000-0000-4000-8000-000000000002'}).success).toBe(true);});
 it('requires the number of the head of family, and the word that they agreed to it',()=>{expect(invitationInput.parse(input).whatsapp).toBe('+33 6 12 34 56 78');expect(invitationInput.safeParse({...input,whatsapp:''}).success).toBe(false);expect(invitationInput.safeParse({...input,consent:false}).success).toBe(false);const {whatsapp:_number,...without}=input;expect(invitationInput.safeParse(without).success).toBe(false);});
 it('invalidates access when its email identity changes',()=>{expect(recipientIdentityChanged('camille@example.com','alex@example.com')).toBe(true);expect(recipientIdentityChanged('Camille@example.com',' camille@example.com ')).toBe(false);});
});