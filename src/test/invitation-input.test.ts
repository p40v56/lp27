import { describe, expect, it } from 'vitest';
import { invitationInput, recipientIdentityChanged } from '@/lib/invitation-input';

const input={groupId:null,groupName:'Famille Test',name:'Camille Test',email:' Camille@example.com ',locale:'fr',companions:['Alex Test'],events:['10000000-0000-4000-8000-000000000001'],slots:1};
describe('Guest invitation creation',()=>{
 it('requires a sign-in email for the invitation recipient',()=>{expect(invitationInput.safeParse({...input,email:''}).success).toBe(false);});
 it('normalizes the access email',()=>{expect(invitationInput.parse(input).email).toBe('camille@example.com');});
 it('requires an event for a new guest',()=>{expect(invitationInput.safeParse({...input,events:[]}).success).toBe(false);});
 it('requires a group name only when creating a group',()=>{expect(invitationInput.safeParse({...input,groupName:''}).success).toBe(false);expect(invitationInput.safeParse({...input,groupName:'',groupId:'10000000-0000-4000-8000-000000000002'}).success).toBe(true);});
 it('invalidates access when its email identity changes',()=>{expect(recipientIdentityChanged('camille@example.com','alex@example.com')).toBe(true);expect(recipientIdentityChanged('Camille@example.com',' camille@example.com ')).toBe(false);});
});