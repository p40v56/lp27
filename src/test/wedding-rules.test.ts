import {describe,it,expect} from 'vitest';
import {groupState,normalizeContact,uniqueDestinations,allowedPhoto,photoLimit,calendarFile} from '@/lib/wedding-rules';
const eligibility=[{guest_id:'camille',event_id:'wedding'},{guest_id:'alex',event_id:'wedding'}];
describe('Shared wedding invitation rules',()=>{
 it('keeps an unanswered plus-one in the partial audience',()=>{expect(groupState(eligibility,[{guest_id:'camille',event_id:'wedding',attending:true},{guest_id:'alex',event_id:'wedding',attending:false}],[{state:'unanswered'}])).toBe('partial');});
 it('counts a declined additional place as an answer',()=>{expect(groupState(eligibility,[{guest_id:'camille',event_id:'wedding',attending:true},{guest_id:'alex',event_id:'wedding',attending:false}],[{state:'declined'}])).toBe('complete');});
 it('marks a household without any answers outstanding',()=>{expect(groupState(eligibility,[],[{state:'unanswered'}])).toBe('outstanding');});
 it('recognises pasted French international numbers',()=>{expect(normalizeContact('whatsapp','+33 6 12 34 56 78')).toBe('+33612345678');});
 it('recognises pasted British international numbers',()=>{expect(normalizeContact('whatsapp','+44 7911 123456')).toBe('+447911123456');});
 it('recognises pasted Lebanese international numbers',()=>{expect(normalizeContact('whatsapp','+961 71 123 456')).toBe('+96171123456');});
 it('deduplicates one destination across selected groups',()=>{expect(uniqueDestinations([{channel:'email',destination:'guest@example.com'},{channel:'email',destination:'GUEST@example.com'}])).toHaveLength(1);});
 it('only accepts JPEG PNG and WebP photos up to 15 MB',()=>{expect(photoLimit).toBe(15728640);expect(allowedPhoto('image/jpeg',15728640)).toBe(true);expect(allowedPhoto('image/png',15728641)).toBe(false);expect(allowedPhoto('image/svg+xml',300)).toBe(false);});
 it('exports the event instant using UTC for correct local conversion',()=>{const calendar=calendarFile({id:'event',starts_at:'2027-06-12T16:00:00+02:00',name:{fr:'Mariage'},venue:{fr:'Lieu'}},'fr');expect(calendar).toContain('DTSTART:20270612T140000Z');});
});
