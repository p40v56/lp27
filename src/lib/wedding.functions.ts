import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { allowedPhoto, guestText, isSeatingFile, normalizeContact, planRatioRange, planSpot, readSeatPositions, readSeatingPlan, tableScaleRange } from './wedding-rules';
import { isSpotifyImageUrl, isSpotifyTrackId } from './spotify-search';
import { isWeddingDay, mealCountLimit, mealNameLimit, readSettings, templateLanguageFor, validDate, validTemplateLanguage, validTemplateName, validTimeZone, zonedTimeToInstant } from './wedding-settings';
import { isProgrammeFile, momentAddressLimit, momentBodyLimit, momentTitleLimit, programmeImageLimit, programmeLimit, readProgramme, replyLabel, replyNameLimit, sortProgramme, validEventId, validMomentId, validMomentImage, validMomentTime } from './programme';
import { plainText } from './rich-text';
import { codeMailWords, composeMail, linkPages, mailLink, siteOrigin } from './mail';
import { cardColors, cardFonts, cardLimits, readInvitationDesign, savedInvitationDesign } from './invitation-design';
import { allRows, audiencePlan, readJobRun, checked, codeSession, deliverEmail, deliveryNote, networkErrorCode, deliverWhatsApp, emailBlock, issuePersonalToken, linkFingerprint, processSend, recipientAccount, required, senderLine, sendingStatus, shortLinkHolder, writeGuestContact, guardedCode, mayAskCode, whatsappBlock, whatsappConnected, type Client } from './sending';
import { codeTooSoon, phoneCodeBlock, phoneNumber, recipientForEmail, recipientForNumber } from './sign-in';
import { groupSlugPattern, linkPath, shortCodePattern } from './short-link';
import { envelopeModes } from './envelope';
import { dressImageLimit, driveDestination, driveMinutesLimit, drivesCredited, isSiteFile, pageTextLimit, placeLimit, readDressCode, readDrives, readTravel, shortTextLimit, stayDrive, stayLimit, validDressImage, validPageId, validStanding, validTravelImage, validWebsite } from './site-pages';
import { fillDrives } from './travel-drives';
import { mailImageUrl, publicPictures, readMailImage, readPublicPicture, readSiteDescription, siteDescriptionLimit, siteImageTypes, sitePages, siteTitleLimit } from './site-description';
import { forgetSiteInfo } from './site.functions';
import { composedRow, messageLocales, replyFilters, textFor, type MessageTexts } from './message-spec';
import { invitationInput, recipientIdentityChanged } from './invitation-input';
import { bothContacts, guestContactInput } from './guest-contact-input';
import type { Database } from '@/integrations/supabase/types';

const locales = z.enum(['fr','en','ar']);
const uuid = z.string().uuid();
async function assertAdmin(client: Client) {
  const { data, error }=await client.rpc('wedding_is_admin');
  if(error || !data) throw new Error('Accès administrateur et seconde vérification requis.');
}
async function assertGroup(client: Client, id: string) {
  const {data,error}=await client.rpc('wedding_can_access_group',{target_group:id});
  if(error || !data) throw new Error('Invitation indisponible.');
}
async function photoUrls(client: Client, rows: Database['public']['Tables']['wedding_photos']['Row'][]) {
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  // Rows have already passed the caller's RLS before signing.
  return Promise.all(rows.map(async row => {
    const {data}=await supabaseAdmin.storage.from('wedding-private').createSignedUrl(row.storage_path,120);
    const signed=data?.signedUrl;
    const runtime=process.env['SUPABASE_URL'];
    const browser=import.meta.env['VITE_SUPABASE_URL'];
    const url=signed && runtime && browser ? signed.replace(runtime.replace(/\/+$/,''),browser.replace(/\/+$/,'')) : signed??'';
    return {...row,url};
  }));
}
const isGroupMessage=(path: string)=>path.startsWith('messages/');
// The card's illustration is one file of the private storage, always at the same place.
const invitationArtPath='invitation/chateau.webp';
// A link to the illustration that expires. Without the file the link is empty and the card is shown
// without its picture: a missing file must never keep a guest out of their invitation.
async function invitationArtUrl() {
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const art=await supabaseAdmin.storage.from('wedding-private').createSignedUrl(invitationArtPath,3600);
  if(art.error) console.error(`Invitation illustration: ${art.error.message}`);
  // Where the server and the browser reach the storage at different addresses, the link is rewritten for the browser; otherwise it is left as it is.
  const serverAddress=(process.env['SUPABASE_URL']??'').replace(/\/+$/,''),browserAddress=(import.meta.env['VITE_SUPABASE_URL']??'').replace(/\/+$/,'');
  const signed=art.data?.signedUrl??'';
  return signed&&serverAddress&&browserAddress?signed.replace(serverAddress,browserAddress):signed;
}
// Imported programme pictures are private files: each reader receives a link that expires.
async function programmeImageUrls(images: string[]) {
  const paths=[...new Set(images.filter(isSiteFile))];
  if(!paths.length) return {} as Record<string,string>;
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const runtime=(process.env['SUPABASE_URL']??'').replace(/\/+$/,'');
  const browser=(import.meta.env['VITE_SUPABASE_URL']??'').replace(/\/+$/,'');
  const entries=await Promise.all(paths.map(async path=>{
    const {data}=await supabaseAdmin.storage.from('wedding-private').createSignedUrl(path,21600);
    const signed=data?.signedUrl??'';
    return [path,signed&&runtime&&browser?signed.replace(runtime,browser):signed] as const;
  }));
  return Object.fromEntries(entries) as Record<string,string>;
}
// Imported pictures that nothing shows any more are removed from the private storage.
// A picture imported within the last hour is left alone: the other administrator may not have saved yet.
async function removeUnusedFiles(folder: 'programme'|'travel'|'dresscode'|'seating', used: string[]) {
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const recent=Date.now()-3600_000, kept=new Set(used);
  const stored=await supabaseAdmin.storage.from('wedding-private').list(folder,{limit:300});
  const unused=(stored.data??[]).filter(file=>!(file.created_at&&new Date(file.created_at).getTime()>recent)).map(file=>`${folder}/${file.name}`).filter(path=>!kept.has(path));
  if(unused.length) await supabaseAdmin.storage.from('wedding-private').remove(unused);
}
// Checks that the bytes really are the announced kind of picture.
function pictureBytes(type: 'image/jpeg'|'image/png'|'image/webp', base64: string) {
  const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  const isJpeg=bytes[0]===255 && bytes[1]===216;
  const isPng=bytes[0]===137 && bytes[1]===80 && bytes[2]===78 && bytes[3]===71;
  const isWebp=new TextDecoder().decode(bytes.slice(0,4))==='RIFF' && new TextDecoder().decode(bytes.slice(8,12))==='WEBP';
  return {bytes,genuine:type==='image/jpeg'&&isJpeg || type==='image/png'&&isPng || type==='image/webp'&&isWebp};
}
export const guestInvitation = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
  .inputValidator((input:unknown)=>z.object({groupId:uuid.optional()}).parse(input))
  .handler(async({data,context})=>{
    const client=context.supabase;
    const recipientResult=await client.from('invitation_recipients').select('id,group_id,name,preferred_language,sign_in_email').eq('user_id',context.userId).is('revoked_at',null).maybeSingle();
    const recipient=checked(recipientResult);
    const id=data.groupId ?? recipient?.group_id;
    if(!id) throw new Error('Invitation indisponible.');
    await assertGroup(client,id);
    const [group,guests,events,eligibility,responses,songs,contacts,slots,sections,tables,seats,photos]=await Promise.all([
      client.from('invitation_groups').select('*').eq('id',id).single(),
      client.from('wedding_guests').select('*').eq('group_id',id),
      client.from('wedding_events').select('*').eq('published',true).order('starts_at'),
      client.from('event_eligibility').select('*'),
      client.from('wedding_responses').select('*').eq('group_id',id),
      client.from('wedding_songs').select('*').eq('group_id',id),
      client.from('wedding_contacts').select('*').eq('group_id',id),
      client.from('wedding_plus_ones').select('*').eq('group_id',id),
      client.from('wedding_sections').select('*').eq('published',true).order('position'),
      client.from('wedding_tables').select('*'),client.from('wedding_seats').select('*'),
      // A group sees only what it shared itself, never another group's memories.
      client.from('wedding_photos').select('*').eq('group_id',id).order('created_at',{ascending:false}),
    ]);
    const ownGuests=checked(guests) ?? [];
    const ownEligibility=(checked(eligibility) ?? []).filter(e=>ownGuests.some(g=>g.id===e.guest_id));
    const ownEvents=(checked(events) ?? []).filter(e=>ownEligibility.some(x=>x.event_id===e.id));
    const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
    const settings=required(checked(await supabaseAdmin.from('wedding_settings').select('values').single()));
    const config=readSettings(settings.values);
    const postcardUrl=await invitationArtUrl();
    // Names, date, venue and deadline are private: they are read here, after the
    // invitation check, and never placed in public pages or the code bundle.
    // The programme is private too. Hidden moments stay with the administrators.
    const moments=sortProgramme(readProgramme(settings.values).filter(m=>m.published),config.weddingDate);
    const momentImages=await programmeImageUrls(moments.map(m=>m.image));
    // calendarStart: the exact instant of a moment guests may add to their calendar, read on the venue's clock.
    const programme=moments.map(m=>{const day=m.date||config.weddingDate;return {id:m.id,date:day,time:m.time,title:m.title,body:m.body,image:m.image,imageUrl:momentImages[m.image]??'',address:m.address,calendarStart:m.calendar&&day&&m.time?zonedTimeToInstant(`${day}T${m.time}`,config.weddingTimeZone)??'':''};});
    // A group's note to the couple is kept beside its memories, under its own path.
    const ownRows=checked(photos) ?? [];
    // Read past the per-person rule on memories: either recipient of the group sees and edits the same note.
    const groupMessage=checked(await supabaseAdmin.from('wedding_photos').select('caption').eq('storage_path',`messages/${id}.txt`).maybeSingle())?.caption??'';
    // Moments that ask for a reply without a dish.
    const noMealEvents=readProgramme(settings.values).filter(m=>m.rsvp&&!m.meal&&m.eventId).map(m=>m.eventId);
    // Moments marked as the dancing: the song promise is offered to the guests who come to them.
    const songEvents=readProgramme(settings.values).filter(m=>m.rsvp&&m.dance&&m.eventId).map(m=>m.eventId);
    // The pages the administrators fill in. Pictures are private files, read through links that expire.
    const savedTravel=readTravel(settings.values), savedDress=readDressCode(settings.values);
    const arrival=driveDestination(savedTravel), savedDrives=readDrives(settings.values);
    const pageImages=await programmeImageUrls([...savedTravel.places.map(p=>p.image),...savedTravel.stays.map(s=>s.image),...savedDress.images]);
    // saved: once the page was saved, the older free text of the Content tab is no longer shown.
    const savedValues=settings.values;
    const travel={saved:!!savedValues&&typeof savedValues==='object'&&!Array.isArray(savedValues)&&'travel' in savedValues,intro:savedTravel.intro,places:savedTravel.places.map(p=>({...p,imageUrl:pageImages[p.image]??''})),
      // The drive to the place of the reception, for the lodgings whose two addresses it was worked out for.
      driveTo:arrival?.id??'',driveLabel:savedTravel.driveLabel,driveCredit:drivesCredited(savedTravel,savedDrives),stays:savedTravel.stays.map(({driveMinutes:_typed,...s})=>({...s,imageUrl:pageImages[s.image]??'',drive:stayDrive({...s,driveMinutes:_typed},arrival,savedDrives)}))};
    const dressCode=savedDress.published?{tagline:savedDress.tagline,note:savedDress.note,her:savedDress.her,him:savedDress.him,body:savedDress.body,images:savedDress.images.map(image=>({image,url:pageImages[image]??''}))}:null;
    // The venue's picture is a private file too, and goes out with the published seating only.
    const venuePlan=readSeatingPlan(settings.values);
    const venuePicture=config.seatingPublished&&venuePlan.image?(await programmeImageUrls([venuePlan.image]))[venuePlan.image]??'':'';
    const seatingPlan=config.seatingPublished?{imageUrl:venuePicture,ratio:venuePicture?venuePlan.ratio:0,tableScale:venuePlan.tableScale,spots:venuePlan.spots}:{imageUrl:'',ratio:0,tableScale:1,spots:{}};
    const guestSettings={seatingPlan,seatPositions:config.seatingPublished?readSeatPositions(settings.values):{},seatingPublished:config.seatingPublished,seatingDate:config.seatingDate,weddingDay:isWeddingDay(config),envelope:config.envelope,defaultLanguage:config.defaultLanguage,coupleNames:config.coupleNames,weddingDate:config.weddingDate,weddingVenue:config.weddingVenue,rsvpDeadline:config.rsvpDeadline,songCutoff:config.songCutoff,mealOptions:config.mealOptions,songRequired:config.songRequired,rsvpOpen:config.rsvpOpen};
    return {viewerId:context.userId,postcardUrl,invitationDesign:savedInvitationDesign(settings.values),recipient,group:required(checked(group)),guests:ownGuests,events:ownEvents.map(event=>{const moment=readProgramme(settings.values).find(m=>m.rsvp&&m.eventId===event.id);return moment?{...event,name:replyEventName(moment)}:event;}),eligibility:ownEligibility.filter(e=>ownEvents.some(v=>v.id===e.event_id)),responses:checked(responses) ?? [],songs:checked(songs) ?? [],contacts:checked(contacts) ?? [],slots:checked(slots) ?? [],sections:checked(sections) ?? [],tables:checked(tables) ?? [],seats:checked(seats) ?? [],photos:await photoUrls(client,ownRows.filter(row=>!isGroupMessage(row.storage_path))),settings:guestSettings,programme,groupMessage,noMealEvents,songEvents,travel,dressCode};
  });
export type InvitationData = Awaited<ReturnType<typeof guestInvitation>>;

export const saveGuestResponse = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
  .inputValidator((input:unknown)=>z.object({guestId:uuid,eventId:uuid,attending:z.boolean(),meal:z.string().max(200),dietary:z.string().max(1000),name:z.string().max(200),version:z.number().int().min(0)}).parse(input))
  .handler(async({data,context})=>{
    // Who comes gives an address and a number (one of the two when an administrator answers for them); who declines owes nothing.
    if(data.attending) {
      const guest=required(checked(await context.supabase.from('wedding_guests').select('email,whatsapp').eq('id',data.guestId).single()));
      if(!guest.email&&!guest.whatsapp)throw new Error('E-mail ou WhatsApp requis.');
      if(!bothContacts(guest)&&(await context.supabase.rpc('wedding_is_admin')).data!==true)throw new Error('E-mail et numéro de téléphone requis pour chaque personne présente.');
    }
    return checked(await context.supabase.rpc('wedding_save_response',{p_guest:data.guestId,p_event:data.eventId,p_attending:data.attending,p_meal:data.meal,p_dietary:data.dietary,p_name:data.name,p_version:data.version}));});

// What a person gives to be written to. Whether both are owed depends on the reply, and is checked when the reply is saved.
export const saveGuestContact=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((input:unknown)=>guestContactInput.parse(input)).handler(async({data,context})=>{
  return checked(await context.supabase.rpc('wedding_save_guest_contact',{p_guest:data.guestId,p_first:data.firstName,p_last:data.lastName,p_email:data.email?normalizeContact('email',data.email):'',p_whatsapp:data.whatsapp?normalizeContact('whatsapp',data.whatsapp):'',p_consent:data.consent}));
});

export const savePlusOne = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
  .inputValidator((input:unknown)=>z.object({id:uuid,name:z.string().trim().max(200),declined:z.boolean(),version:z.number().int().positive()}).parse(input))
  .handler(async({data,context})=>checked(await context.supabase.rpc('wedding_save_plus_one',{p_slot:data.id,p_name:data.name,p_declined:data.declined,p_version:data.version})));

export const updateGuestDetails = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
  .inputValidator((input:unknown)=>z.discriminatedUnion('kind',[
    z.object({kind:z.literal('song'),groupId:uuid,guestId:uuid,title:z.string().trim().min(1).max(200),artist:z.string().max(200),trackUrl:z.string().regex(/^https:\/\/open\.spotify\.com\/track\/[A-Za-z0-9]+(?:\?[^\s]*)?$/).optional(),trackId:z.string().refine(isSpotifyTrackId).optional(),coverUrl:z.string().max(500).refine(isSpotifyImageUrl).optional()}),
    z.object({kind:z.literal('removeSong'),groupId:uuid,id:uuid}),
    z.object({kind:z.literal('contact'),groupId:uuid,channel:z.enum(['email','whatsapp']),destination:z.string().max(254),consent:z.boolean()}),
    z.object({kind:z.literal('removeContact'),groupId:uuid,id:uuid}),
    z.object({kind:z.literal('language'),groupId:uuid,locale:locales}),
  ]).parse(input))
  .handler(async({data,context})=>{
    await assertGroup(context.supabase,data.groupId);
    const c=context.supabase;
    if(data.kind==='song') checked(await c.from('wedding_songs').insert({group_id:data.groupId,guest_id:data.guestId,title:data.title,artist:data.artist,track_url:data.trackUrl??null,track_id:data.trackId??null,cover_url:data.coverUrl??null}));
    if(data.kind==='removeSong') checked(await c.from('wedding_songs').delete().eq('id',data.id).eq('group_id',data.groupId));
    if(data.kind==='contact') {
      if(data.channel==='whatsapp' && !data.consent) throw new Error('Confirmation du propriétaire du numéro requise.');
      checked(await c.from('wedding_contacts').upsert({group_id:data.groupId,channel:data.channel,destination:normalizeContact(data.channel,data.destination),consent_at:data.consent?new Date().toISOString():null,confirmed_by:context.userId},{onConflict:'group_id,channel,destination'}));
    }
    if(data.kind==='removeContact') checked(await c.from('wedding_contacts').delete().eq('id',data.id).eq('group_id',data.groupId));
    if(data.kind==='language') {
      const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
      checked(await supabaseAdmin.from('invitation_recipients').update({preferred_language:data.locale}).eq('user_id',context.userId).eq('group_id',data.groupId));
    }
    return {saved:true};
  });

// Changes the saved plan of the venue and nothing else in the settings; left alone when nothing changes.
async function changeSeatingPlan(c:Client,change:(plan:ReturnType<typeof readSeatingPlan>)=>ReturnType<typeof readSeatingPlan>) {
  const current=required(checked(await c.from('wedding_settings').select('values').single())).values;
  const obj=current && typeof current==='object' && !Array.isArray(current)?current:{};
  const before=readSeatingPlan(current),next=change(before);
  if(JSON.stringify(next)!==JSON.stringify(before)) checked(await c.from('wedding_settings').update({values:{...obj,seating_plan:next}}).eq('id',true));
  return next;
}
export const weddingManagement = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const c=context.supabase;await assertAdmin(c);
  // Lists that can pass a thousand rows (answers, messages sent) are read page by page: a single call stops at a thousand without saying so.
  const [groups,guests,recipients,events,eligibility,responses,songs,contacts,slots,sections,tables,seats,photos,sends,deliveries,settings,audit]=await Promise.all([
    c.from('invitation_groups').select('*').order('display_name'),c.from('wedding_guests').select('*').order('name'),c.from('invitation_recipients').select('id,group_id,name,sign_in_email,recipient_slot,preferred_language,revoked_at,user_id'),c.from('wedding_events').select('*'),allRows((from,to)=>c.from('event_eligibility').select('*').order('guest_id').order('event_id').range(from,to)),allRows((from,to)=>c.from('wedding_responses').select('*').order('id').range(from,to)),allRows((from,to)=>c.from('wedding_songs').select('*').order('id').range(from,to)),c.from('wedding_contacts').select('*'),c.from('wedding_plus_ones').select('*'),c.from('wedding_sections').select('*').order('position'),c.from('wedding_tables').select('*'),c.from('wedding_seats').select('*'),c.from('wedding_photos').select('*').order('created_at',{ascending:false}),c.from('wedding_sends').select('*').order('created_at',{ascending:false}),allRows((from,to)=>c.from('wedding_deliveries').select('*').order('id').range(from,to)),c.from('wedding_settings').select('values').single(),c.from('wedding_audit_log').select('*').order('recorded_at',{ascending:false}).limit(300),
  ]);
  const savedSettings=required(checked(settings)).values;
  const postcardUrl=await invitationArtUrl();
  const allPhotos=checked(photos)??[];
  const groupMessages=allPhotos.filter(row=>isGroupMessage(row.storage_path)).map(row=>({groupId:row.group_id,text:row.caption,savedAt:row.created_at}));
  return {postcardUrl,groups:checked(groups)??[],guests:checked(guests)??[],recipients:checked(recipients)??[],events:checked(events)??[],eligibility,responses,songs,contacts:checked(contacts)??[],slots:checked(slots)??[],sections:checked(sections)??[],tables:checked(tables)??[],seats:checked(seats)??[],photos:await photoUrls(c,allPhotos.filter(row=>!isGroupMessage(row.storage_path))),groupMessages,sends:checked(sends)??[],deliveries,settings:savedSettings,sendingStatus:sendingStatus(),programmeImages:await programmeImageUrls([readSeatingPlan(savedSettings).image,...readProgramme(savedSettings).map(m=>m.image),...readTravel(savedSettings).places.map(p=>p.image),...readTravel(savedSettings).stays.map(x=>x.image),...readDressCode(savedSettings).images]),audit:checked(audit)??[]};
});
export type ManagementData=Awaited<ReturnType<typeof weddingManagement>>;
export const createGuestInvitation = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>invitationInput.parse(input))
 .handler(async({data,context})=>{
   await assertAdmin(context.supabase);
   // Refused before anything is created: a head of family has a number the site can write to.
   const whatsapp=normalizeContact('whatsapp',data.whatsapp);
   const result=checked(await context.supabase.rpc('wedding_create_invitation',{
     // Generated RPC types omit SQL nullability; null means create a new group.
     p_group:data.groupId as string,p_group_name:data.groupName,p_name:data.name,p_email:data.email,
     p_language:data.locale,p_companions:data.companions,p_events:data.events,p_slots:data.slots,
   }));
   const created=z.object({groupId:uuid,recipientId:uuid}).parse(result);
   const members=checked(await context.supabase.from('wedding_guests').select('*').eq('group_id',created.groupId)) ?? [];
   const self=members.find(g=>!g.is_plus_one&&sameName(g.name,data.name));
   if(self) await writeGuestContact(context.supabase,self,{email:data.email,whatsapp,consent:true},context.userId);
   return created;
 });
const textMap=z.partialRecord(locales,z.string().max(20000));
// The blocks of the invitation card, as the design editor sends them.
const cardFontNames=Object.keys(cardFonts) as [keyof typeof cardFonts,...(keyof typeof cardFonts)[]];
const cardColorNames=Object.keys(cardColors) as [keyof typeof cardColors,...(keyof typeof cardColors)[]];
const cardText=z.partialRecord(locales,z.string().max(cardLimits.text));
const cardCommon={id:z.string().regex(/^[a-z0-9-]{1,40}$/),visible:z.boolean(),space:z.number().int().min(cardLimits.space[0]).max(cardLimits.space[1]),align:z.enum(['start','center','end'])};
const dateOrEmpty=z.string().refine(v=>v===''||!!validDate(v),'Date invalide.');
const shortMap=z.partialRecord(locales,z.string().max(shortTextLimit)), richMap=z.partialRecord(locales,z.string().max(pageTextLimit));
// What a moment that asks for a reply is called in each language: read the same way when the
// programme is saved and when a guest opens the reply, so a translation never waits for a new save.
const replyEventName=(moment:Parameters<typeof replyLabel>[0])=>Object.fromEntries(Object.entries(replyLabel(moment)).map(([locale,text])=>[locale,plainText(text??'')]));
const settingKeys={coupleNames:'couple_names',weddingDate:'wedding_date',weddingVenue:'wedding_venue',weddingTimeZone:'wedding_time_zone',rsvpDeadline:'rsvp_deadline',songCutoff:'song_cutoff',mealOptions:'meal_options',songRequired:'song_required',rsvpOpen:'rsvp_enabled',seatingPublished:'seating_published',seatingDate:'seating_date',weddingDayMode:'wedding_day_mode',defaultLanguage:'default_language',senderEmail:'sender_email',senderName:'sender_name',sendingEnabled:'sending_enabled',accessEmailEnabled:'access_email_enabled',whatsappTemplate:'whatsapp_template',whatsappLanguages:'whatsapp_languages',whatsappEnabled:'whatsapp_enabled',adminTwoStep:'admin_two_step',contactLinks:'contact_links',shortLinks:'short_links',envelope:'envelope_animation',codeTemplate:'whatsapp_code_template',phoneCodes:'phone_codes_enabled'} as const;
// What an administrator may write for a guest: an address, a number, and their word that the number's owner agreed
// to be written to on WhatsApp. A field left out is left as it is; an empty one is cleared.
const contactFields={email:z.string().trim().max(254).optional(),whatsapp:z.string().trim().max(40).optional(),consent:z.boolean().optional()};
const manageSchema = z.discriminatedUnion('kind',[
    z.object({kind:z.literal('group'),id:uuid.optional(),name:z.string().trim().min(1).max(200),locale:locales,slots:z.number().int().min(0).max(10)}),
    z.object({kind:z.literal('guest'),id:uuid.optional(),groupId:uuid,name:z.string().trim().min(1).max(200),events:z.array(uuid),...contactFields}),
    z.object({kind:z.literal('recipient'),id:uuid.optional(),groupId:uuid,name:z.string().trim().min(1).max(200),email:z.string().email(),slot:z.number().int().min(1).max(2),locale:locales,whatsapp:contactFields.whatsapp,consent:contactFields.consent}),
    z.object({kind:z.literal('revoke'),id:uuid}),
    z.object({kind:z.literal('deleteGroup'),id:uuid}),
    z.object({kind:z.literal('section'),id:uuid,title:textMap,body:textMap,published:z.boolean()}),
    z.object({kind:z.literal('table'),id:uuid.optional(),name:z.string().trim().min(1).max(100),capacity:z.number().int().min(1).max(40),x:z.number().int().min(0).max(100),y:z.number().int().min(0).max(100),spot:z.object({x:z.number().min(0).max(100),y:z.number().min(0).max(100)}).optional()}),
    // The picture of the venue behind the tables, and the size every table is drawn at. Only what is given changes.
    z.object({kind:z.literal('seatingPlan'),image:z.string().max(60).refine(v=>v===''||isSeatingFile(v),'Image invalide.').optional(),ratio:z.number().min(planRatioRange[0]).max(planRatioRange[1]).optional(),tableScale:z.number().min(tableScaleRange[0]).max(tableScaleRange[1]).optional()}),
    // position: the place around the table, 0 at the top. replace: the guest who held that place and leaves the table.
    z.object({kind:z.literal('seat'),guestId:uuid,tableId:uuid.nullable(),position:z.number().int().min(0).max(39).optional(),replace:uuid.optional()}),
    z.object({kind:z.literal('deleteTable'),id:uuid}),
    z.object({kind:z.literal('photo'),id:uuid,state:z.enum(['approved','rejected','awaiting'])}),
    z.object({kind:z.literal('publishEvent'),id:uuid,published:z.boolean()}),
    // Only the keys present are changed; every other setting is left as it is.
    z.object({kind:z.literal('settings'),values:z.object({coupleNames:z.string().trim().max(120),weddingDate:dateOrEmpty,weddingVenue:z.string().trim().max(300),weddingTimeZone:z.string().max(80).refine(v=>!!validTimeZone(v),'Fuseau horaire invalide.'),rsvpDeadline:dateOrEmpty,songCutoff:z.string().max(40).regex(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2}))?$/),mealOptions:z.array(z.string().trim().min(1).max(mealNameLimit)).max(mealCountLimit),songRequired:z.boolean(),rsvpOpen:z.boolean(),seatingPublished:z.boolean(),seatingDate:z.string().max(100),weddingDayMode:z.enum(['auto','on','off']),defaultLanguage:locales,senderEmail:z.string().trim().toLowerCase().max(200).refine(v=>v===''||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),'Adresse d’expédition invalide.'),senderName:z.string().trim().max(80).regex(/^[^<>"\r\n]*$/,'Le nom d’expéditeur ne peut pas contenir < > ou des guillemets.'),sendingEnabled:z.boolean(),accessEmailEnabled:z.boolean(),whatsappTemplate:z.string().trim().max(512).refine(v=>v===''||!!validTemplateName(v),'Le nom du modèle ne contient que des minuscules, des chiffres et des tirets bas.'),whatsappLanguages:z.record(locales,z.string().trim().max(10).refine(v=>v===''||!!validTemplateLanguage(v),'Code de langue invalide (exemples : fr, en_US, ar).')),whatsappEnabled:z.boolean(),adminTwoStep:z.boolean(),contactLinks:z.boolean(),shortLinks:z.boolean(),envelope:z.enum(envelopeModes),codeTemplate:z.string().trim().max(512).refine(v=>v===''||!!validTemplateName(v),'Le nom du modèle ne contient que des minuscules, des chiffres et des tirets bas.'),phoneCodes:z.boolean()}).partial()}),
    z.object({kind:z.literal('event'),id:uuid.optional(),name:textMap,venue:textMap,startsLocal:z.string().max(16),timeZone:z.string().min(1).max(80),published:z.boolean()}),
    z.object({kind:z.literal('deleteGuest'),id:uuid}),
    // "Travel and stay": the places of the day and where to sleep. Saved whole, every field optional.
    z.object({kind:z.literal('travel'),driveTo:z.string().max(40).refine(v=>v===''||validPageId(v),'Lieu d’arrivée invalide.').default(''),driveLabel:shortMap.default({}),driveAuto:z.boolean().default(false),intro:richMap,places:z.array(z.object({id:z.string().refine(validPageId,'Identifiant invalide.'),label:shortMap.default({}),name:shortMap,address:z.string().trim().max(shortTextLimit),schedule:shortMap,parking:shortMap,notes:richMap,image:z.string().max(60).refine(validTravelImage,'Image invalide.')})).max(placeLimit),stays:z.array(z.object({id:z.string().refine(validPageId,'Identifiant invalide.'),name:z.string().trim().max(shortTextLimit),image:z.string().max(60).refine(validTravelImage,'Image invalide.'),website:z.string().trim().max(300).refine(validWebsite,'Le site web doit commencer par https:// ou http://.'),address:z.string().trim().max(shortTextLimit),standing:z.string().refine(validStanding,'Standing invalide.'),price:z.string().trim().max(60),rooms:z.string().trim().max(60),notes:richMap,driveMinutes:z.number().int().min(0).max(driveMinutesLimit).default(0)})).max(stayLimit)}),
    z.object({kind:z.literal('invitationDesign'),blocks:z.array(z.discriminatedUnion('kind',[
      z.object({kind:z.literal('text'),...cardCommon,text:cardText,font:z.enum(cardFontNames),size:z.number().int().min(cardLimits.size[0]).max(cardLimits.size[1]),color:z.enum(cardColorNames),uppercase:z.boolean(),italic:z.boolean(),bold:z.boolean()}),
      z.object({kind:z.literal('image'),...cardCommon,width:z.number().int().min(cardLimits.imageWidth[0]).max(cardLimits.imageWidth[1])}),
      z.object({kind:z.literal('rule'),...cardCommon,width:z.number().int().min(cardLimits.ruleWidth[0]).max(cardLimits.ruleWidth[1])}),
      z.object({kind:z.literal('button'),...cardCommon,text:cardText}),
    ])).min(1).max(cardLimits.blocks)}),
    z.object({kind:z.literal('dressCode'),published:z.boolean(),tagline:shortMap.default({}),note:shortMap.default({}),her:richMap.default({}),him:richMap.default({}),body:richMap,images:z.array(z.string().max(60).refine(validDressImage,'Image invalide.')).max(dressImageLimit)}),
    // The whole programme is saved at once, in the order the administrators see it.
    z.object({kind:z.literal('programme'),moments:z.array(z.object({id:z.string().refine(validMomentId,'Identifiant invalide.'),date:dateOrEmpty,time:z.string().refine(validMomentTime,'Heure invalide.'),title:z.partialRecord(locales,z.string().max(momentTitleLimit)),body:z.partialRecord(locales,z.string().max(momentBodyLimit)),image:z.string().max(60).refine(validMomentImage,'Image invalide.'),address:z.string().trim().max(momentAddressLimit),published:z.boolean(),rsvp:z.boolean(),replyName:z.partialRecord(locales,z.string().max(replyNameLimit)).default({}),meal:z.boolean(),dance:z.boolean(),calendar:z.boolean(),eventId:z.string().refine(validEventId,'Événement invalide.')})).max(programmeLimit)}),
  ]);
export type ManageInput = z.infer<typeof manageSchema>;
const sameName=(a:string,b:string)=>a.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase()===b.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
export const manageWedding = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
  .inputValidator((input:unknown)=>manageSchema.parse(input))
  .handler(async({data,context})=>{
    const c=context.supabase; await assertAdmin(c);
    let createdId='';
    if(data.kind==='group') {
      const values={display_name:data.name,preferred_language:data.locale,plus_one_slots:data.slots};
      // Changing a group's language moves its recipients to it, so their invitation and messages follow.
      const previous=data.id?required(checked(await c.from('invitation_groups').select('preferred_language').eq('id',data.id).single())).preferred_language:null;
      if(data.id) {
        const occupied=checked(await c.from('wedding_plus_ones').select('*').eq('group_id',data.id).gt('slot',data.slots).eq('state','registered'))??[];
        if(occupied.length) throw new Error('Une place occupée ne peut pas être supprimée.');
      }
      const group=required(checked(data.id?await c.from('invitation_groups').update(values).eq('id',data.id).select().single():await c.from('invitation_groups').insert(values).select().single()));
      const current=checked(await c.from('wedding_plus_ones').select('*').eq('group_id',group.id)) ?? [];
      if(current.some(s=>s.slot>data.slots && s.state==='registered')) throw new Error('Une place occupée ne peut pas être supprimée.');
      for(let i=1;i<=data.slots;i++) if(!current.some(s=>s.slot===i)) checked(await c.from('wedding_plus_ones').insert({group_id:group.id,slot:i}));
      checked(await c.from('wedding_plus_ones').delete().eq('group_id',group.id).gt('slot',data.slots));
      if(previous!==null&&previous!==data.locale) checked(await c.from('invitation_recipients').update({preferred_language:data.locale}).eq('group_id',group.id));
      createdId=group.id;
    }
    if(data.kind==='guest') {
      const values={name:data.name,group_id:data.groupId};
      const guest=required(checked(data.id?await c.from('wedding_guests').update(values).eq('id',data.id).eq('group_id',data.groupId).select().single():await c.from('wedding_guests').insert(values).select().single()));
      // Only removed eligibility rows are deleted; saved responses and songs remain.
      const existing=checked(await c.from('event_eligibility').select('*').eq('guest_id',guest.id)) ?? [];
      for(const e of existing) if(!data.events.includes(e.event_id)) checked(await c.from('event_eligibility').delete().eq('guest_id',guest.id).eq('event_id',e.event_id));
      for(const eventId of data.events) if(!existing.some(e=>e.event_id===eventId)) checked(await c.from('event_eligibility').insert({guest_id:guest.id,event_id:eventId}));
      await writeGuestContact(c,guest,data,context.userId);
      createdId=guest.id;
    }
    if(data.kind==='recipient') {
      const previous=data.id?required(checked(await c.from('invitation_recipients').select('sign_in_email').eq('id',data.id).eq('group_id',data.groupId).single())):null;
      const changed=previous&&recipientIdentityChanged(previous.sign_in_email,data.email);
      // The head of family is one of the group's guests: their address and their number are kept on their own line,
      // where the messages and the code by phone look for them. Nothing is written when the number is missing.
      const members=checked(await c.from('wedding_guests').select('*').eq('group_id',data.groupId)) ?? [];
      const self=members.find(g=>!g.is_plus_one&&sameName(g.name,data.name));
      if(!self) throw new Error('Le chef de famille doit être l’un des invités du groupe.');
      if(!(data.whatsapp===undefined?self.whatsapp:data.whatsapp)) throw new Error('Le chef de famille doit avoir un numéro WhatsApp.');
      if(data.whatsapp&&normalizeContact('whatsapp',data.whatsapp)!==self.whatsapp&&data.consent!==true) throw new Error('Un numéro WhatsApp ne s’enregistre qu’avec l’accord de la personne : cochez la case qui le confirme.');
      const values={group_id:data.groupId,name:data.name,sign_in_email:data.email.trim().toLowerCase(),recipient_slot:data.slot,preferred_language:data.locale,...(changed?{user_id:null,token_hash:null,revoked_at:new Date().toISOString(),access_valid_after:new Date().toISOString()}:{})};
      checked(data.id?await c.from('invitation_recipients').update(values).eq('id',data.id):await c.from('invitation_recipients').insert(values));
      await writeGuestContact(c,self,{email:values.sign_in_email,...(data.whatsapp!==undefined?{whatsapp:data.whatsapp}:{}),...(data.consent!==undefined?{consent:data.consent}:{})},context.userId);
    }
    if(data.kind==='revoke') checked(await c.from('invitation_recipients').update({revoked_at:new Date().toISOString(),token_hash:null,access_valid_after:new Date().toISOString()}).eq('id',data.id));
    if(data.kind==='deleteGroup') checked(await c.from('invitation_groups').delete().eq('id',data.id));
    if(data.kind==='section') checked(await c.from('wedding_sections').update({title:data.title,body:data.body,published:data.published}).eq('id',data.id));
    if(data.kind==='publishEvent') checked(await c.from('wedding_events').update({published:data.published}).eq('id',data.id));
    if(data.kind==='table') {
      const values={name:data.name,capacity:data.capacity,x:data.x,y:data.y};checked(data.id?await c.from('wedding_tables').update(values).eq('id',data.id):await c.from('wedding_tables').insert(values));
      // A table moved by hand keeps its exact spot beside the plan: the table itself only holds whole hundredths.
      if(data.id&&data.spot) await changeSeatingPlan(c,plan=>({...plan,spots:{...plan.spots,[data.id as string]:planSpot(data.spot?.x??50,data.spot?.y??50)}}));
    }
    if(data.kind==='seatingPlan') {
      if(data.image&&data.ratio===undefined) throw new Error('Les proportions du plan sont manquantes.');
      const saved=await changeSeatingPlan(c,plan=>({...plan,...(data.image===undefined?{}:{image:data.image,ratio:data.image?data.ratio??0:0}),...(data.tableScale===undefined?{}:{tableScale:data.tableScale})}));
      await removeUnusedFiles('seating',[saved.image]);
    }
    if(data.kind==='seat') {
      const current=required(checked(await c.from('wedding_settings').select('values').single())).values;
      const obj=current && typeof current==='object' && !Array.isArray(current)?current:{};
      const places=readSeatPositions(current);
      const before=JSON.stringify(places);
      if(!data.tableId) { checked(await c.from('wedding_seats').delete().eq('guest_id',data.guestId)); delete places[data.guestId]; }
      else {
        // The guest who held the chosen place leaves the table, so the table never goes over its capacity.
        if(data.replace&&data.replace!==data.guestId) { checked(await c.from('wedding_seats').delete().eq('guest_id',data.replace).eq('table_id',data.tableId)); delete places[data.replace]; }
        const guest=required(checked(await c.from('wedding_guests').select('*').eq('id',data.guestId).single()));
        checked(await c.rpc('wedding_assign_seat',{p_guest:guest.id,p_table:data.tableId}));
        if(data.position===undefined) delete places[data.guestId];
        else {
          const table=required(checked(await c.from('wedding_tables').select('capacity').eq('id',data.tableId).single()));
          if(data.position>=table.capacity) throw new Error('Cette place n’existe pas à cette table.');
          const neighbours=checked(await c.from('wedding_seats').select('guest_id').eq('table_id',data.tableId))??[];
          for(const n of neighbours) if(n.guest_id!==data.guestId&&places[n.guest_id]===data.position) delete places[n.guest_id];
          places[data.guestId]=data.position;
        }
      }
      if(JSON.stringify(places)!==before) checked(await c.from('wedding_settings').update({values:{...obj,seat_positions:places}}).eq('id',true));
    }
    if(data.kind==='deleteTable') {checked(await c.from('wedding_tables').delete().eq('id',data.id));await changeSeatingPlan(c,plan=>{const spots={...plan.spots};delete spots[data.id];return {...plan,spots};});}
    if(data.kind==='photo') checked(await c.from('wedding_photos').update({state:data.state}).eq('id',data.id));
    if(data.kind==='settings') {
      const current=required(checked(await c.from('wedding_settings').select('values').single())).values;
      const obj=current && typeof current==='object' && !Array.isArray(current)?current:{};
      const changes:Record<string,string|boolean|string[]|Record<string,string>>={};
      for(const [key,value] of Object.entries(data.values)) if(value!==undefined) changes[settingKeys[key as keyof typeof settingKeys]]=value;
      // A new sending address must prove itself again with a test e-mail, and nothing is sent from it until then.
      if(data.values.senderEmail!==undefined&&data.values.senderEmail!==readSettings(current).senderEmail) { changes['sender_verified']=false; changes['sending_enabled']=false; changes['access_email_enabled']=false; }
      if((data.values.sendingEnabled||data.values.accessEmailEnabled)&&!(readSettings(current).senderVerified&&changes['sender_verified']!==false)) throw new Error('Envoyez d’abord un e-mail de test réussi depuis l’adresse d’expédition.');
      // A new template, or new language codes, must prove themselves again with a test message.
      const before=readSettings(current);
      if((data.values.whatsappTemplate!==undefined&&data.values.whatsappTemplate!==before.whatsappTemplate)||(data.values.whatsappLanguages!==undefined&&JSON.stringify(readSettings({whatsapp_languages:data.values.whatsappLanguages}).whatsappLanguages)!==JSON.stringify(before.whatsappLanguages))) { changes['whatsapp_verified']=false; changes['whatsapp_enabled']=false; }
      if(data.values.whatsappEnabled&&!(before.whatsappVerified&&changes['whatsapp_verified']!==false)) throw new Error('Envoyez d’abord un message WhatsApp de test réussi.');
      // A code by phone needs the template that carries it; without one, the choice is switched off again.
      const codeTemplate=data.values.codeTemplate??before.codeTemplate;
      if(data.values.phoneCodes&&!codeTemplate) throw new Error('Indiquez d’abord le nom du modèle des codes de connexion.');
      // A new code template must prove itself with a test code before any real code leaves with it.
      if(data.values.codeTemplate!==undefined&&data.values.codeTemplate!==before.codeTemplate) { changes['whatsapp_code_verified']=false; changes['phone_codes_enabled']=false; }
      if(data.values.phoneCodes&&!(before.codeVerified&&changes['whatsapp_code_verified']!==false)) throw new Error('Envoyez d’abord un code de test réussi.');
      if(data.values.codeTemplate===''&&before.phoneCodes&&data.values.phoneCodes!==true) changes['phone_codes_enabled']=false;
      // Giving up the second sign-in step is only accepted from a session that passed it.
      if(data.values.adminTwoStep===false&&before.adminTwoStep&&context.claims['aal']!=='aal2') throw new Error('Désactiver la seconde vérification demande une session qui l’a passée.');
      // The older manual switch stays in step for anything that still reads it.
      if(data.values.weddingDayMode) changes['wedding_day']=data.values.weddingDayMode==='on';
      checked(await c.from('wedding_settings').update({values:{...obj,...changes}}).eq('id',true));
    }
    if(data.kind==='event') {
      const startsAt=data.startsLocal?zonedTimeToInstant(data.startsLocal,data.timeZone):null;
      if(data.startsLocal&&!startsAt) throw new Error('Date ou fuseau horaire invalide.');
      if(!validTimeZone(data.timeZone)) throw new Error('Fuseau horaire invalide.');
      if(!guestText(data.name,'fr')&&!guestText(data.name,'en')) throw new Error('Nom de l’événement requis.');
      const values={name:data.name,venue:data.venue,starts_at:startsAt,time_zone:data.timeZone,published:data.published};
      if(data.id) checked(await c.from('wedding_events').update(values).eq('id',data.id));
      else {
        // Guests' accounts hold no right to create events; the administrator check above precedes this privileged insert.
        const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
        const created=required(checked(await supabaseAdmin.from('wedding_events').insert(values).select('id').single()));
        return {saved:true,id:created.id};
      }
    }
    if(data.kind==='programme') {
      if(new Set(data.moments.map(m=>m.id)).size!==data.moments.length) throw new Error('Deux moments portent le même identifiant.');
      if(data.moments.some(m=>!guestText(m.title,'fr')&&!guestText(m.title,'en'))) throw new Error('Chaque moment doit avoir un titre en français ou en anglais.');
      const current=required(checked(await c.from('wedding_settings').select('values').single())).values;
      const obj=current && typeof current==='object' && !Array.isArray(current)?current:{};
      const config=readSettings(current);
      const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
      // A moment that asks for a reply is backed by a reply event, kept in step here:
      // created the first time, renamed and re-timed afterwards, and only hidden when the
      // reply is no longer asked, so answers already given are never deleted.
      const events=checked(await c.from('wedding_events').select('id,published'))??[];
      const guests=checked(await c.from('wedding_guests').select('id'))??[];
      const used=new Set<string>();
      const moments=[];
      for(const moment of data.moments) {
        let eventId=moment.eventId&&events.some(e=>e.id===moment.eventId)&&!used.has(moment.eventId)?moment.eventId:'';
        if(moment.rsvp) {
          const day=moment.date||config.weddingDate;
          // Among the choices of the reply, the moment goes by its short name when it has one.
          const values={name:replyEventName(moment),venue:moment.address?{fr:moment.address,en:moment.address,ar:moment.address}:{},starts_at:day?zonedTimeToInstant(`${day}T${moment.time||'12:00'}`,config.weddingTimeZone):null,time_zone:config.weddingTimeZone,published:true};
          const wasAsked=events.find(e=>e.id===eventId)?.published===true;
          if(eventId) checked(await c.from('wedding_events').update(values).eq('id',eventId));
          else eventId=required(checked(await supabaseAdmin.from('wedding_events').insert(values).select('id').single())).id;
          // A reply newly asked goes to every guest; the administrators can then exclude guests one by one.
          if(!wasAsked&&guests.length) checked(await c.from('event_eligibility').upsert(guests.map(g=>({guest_id:g.id,event_id:eventId})),{onConflict:'guest_id,event_id',ignoreDuplicates:true}));
        }
        if(eventId) used.add(eventId);
        moments.push({...moment,eventId});
      }
      const asked=new Set(moments.filter(m=>m.rsvp).map(m=>m.eventId));
      for(const event of events) if(event.published&&!asked.has(event.id)) checked(await c.from('wedding_events').update({published:false}).eq('id',event.id));
      checked(await c.from('wedding_settings').update({values:{...obj,programme:moments}}).eq('id',true));
      await removeUnusedFiles('programme',moments.map(m=>m.image));
    }
    if(data.kind==='invitationDesign') {
      if(new Set(data.blocks.map(b=>b.id)).size!==data.blocks.length) throw new Error('Deux éléments de la carte portent le même identifiant.');
      const current=required(checked(await c.from('wedding_settings').select('values').single())).values;
      const obj=current && typeof current==='object' && !Array.isArray(current)?current:{};
      // Stored as read back: one illustration, one reply link, nothing unreadable.
      checked(await c.from('wedding_settings').update({values:{...obj,invitation_design:readInvitationDesign({blocks:data.blocks})}}).eq('id',true));
    }
    if(data.kind==='travel'||data.kind==='dressCode') {
      const current=required(checked(await c.from('wedding_settings').select('values').single())).values;
      const obj=current && typeof current==='object' && !Array.isArray(current)?current:{};
      if(data.kind==='travel') {
        if(new Set([...data.places,...data.stays].map(x=>x.id)).size!==data.places.length+data.stays.length) throw new Error('Deux fiches portent le même identifiant.');
        if(data.stays.some(s=>!s.name)) throw new Error('Chaque hébergement doit avoir un nom.');
        checked(await c.from('wedding_settings').update({values:{...obj,travel:{intro:data.intro,places:data.places,stays:data.stays,driveTo:data.driveTo,driveLabel:data.driveLabel,driveAuto:data.driveAuto}}}).eq('id',true));
        await removeUnusedFiles('travel',[...data.places.map(p=>p.image),...data.stays.map(s=>s.image)]);
      } else {
        checked(await c.from('wedding_settings').update({values:{...obj,dress_code:{published:data.published,tagline:data.tagline,note:data.note,her:data.her,him:data.him,body:data.body,images:data.images}}}).eq('id',true));
        await removeUnusedFiles('dresscode',data.images);
      }
    }
    if(data.kind==='deleteGuest') {
      // Removing a registered companion frees the additional place for a new answer.
      checked(await c.from('wedding_plus_ones').update({state:'unanswered',guest_id:null}).eq('guest_id',data.id));
      checked(await c.from('wedding_guests').delete().eq('id',data.id));
    }
    return {saved:true,id:createdId};
  });

// A message as the administrators compose it: who it is for, its words in each language, the page its link opens.
const audienceInput=z.object({scope:z.enum(['all','groups','guests']),groups:z.array(uuid).max(2000),guests:z.array(uuid).max(5000),reply:z.enum(replyFilters),event:z.union([uuid,z.literal('')]),eventMode:z.enum(['attending','invited']),language:z.enum(['','fr','en','ar'])});
const textInput=z.object({subject:z.string().trim().max(200),body:z.string().trim().max(10000)}).optional();
const messageInput=z.object({audience:audienceInput,texts:z.object({fr:textInput,en:textInput,ar:textInput}),channels:z.array(z.enum(['email','whatsapp'])).min(1),page:z.enum(linkPages)});
type ComposedMessage=z.infer<typeof messageInput>;
// What is written down for a message, in the site's main language where one text stands for all.
const messageRow=(data: ComposedMessage, values: unknown)=>{const main=readSettings(values).defaultLanguage;return {main,...composedRow(data,main)};};
const originInput=z.string().max(200).refine(v=>!!siteOrigin(v),'Adresse du site invalide.');
const readValues=async(c: Client)=>required(checked(await c.from('wedding_settings').select('values').single())).values;
const valuesObject=(current: unknown)=>current&&typeof current==='object'&&!Array.isArray(current)?current as Record<string,unknown>:{};
// What keeps the messages of a plan from leaving on their own; empty when nothing does.
function planBlock(destinations: {channel:string;status:string}[], values: unknown) {
  const waits=(channel: string)=>destinations.some(d=>d.channel===channel&&d.status==='queued');
  return (waits('email')&&emailBlock(values))||(waits('whatsapp')&&whatsappBlock(values))||'';
}

// Shows who a message would reach and, with record, keeps it as a simulation. Nothing leaves the site.
export const prepareMessage = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>messageInput.extend({record:z.boolean()}).parse(input))
 .handler(async({data,context})=>{
   const c=context.supabase;await assertAdmin(c);
   const settings=await readValues(c);
   const {main,texts,row}=messageRow(data,settings);
   const {destinations,groupIds,reach}=await audiencePlan(c,data,data.audience,!whatsappBlock(settings),main);
   if(data.record) {
     const send=required(checked(await c.from('wedding_sends').insert({...row,group_ids:groupIds,dry_run:true}).select().single()));
     if(destinations.length) checked(await c.from('wedding_deliveries').insert(destinations.map(d=>({channel:d.channel,destination:d.destination,reason:d.status==='queued'?['Simulation : aucun envoi réel',d.reason].filter(Boolean).join(' · '):d.reason,status:d.status==='queued'?'dry_run' as const:'skipped' as const,send_id:send.id}))));
   }
   // Each destination comes with the words it would receive: the text in its language and the sentence the site adds.
   return {destinations:destinations.map(d=>({...d,...textFor(texts,d.language,main)})),reach,dryRun:true,sendingBlock:planBlock(destinations,settings),jobReady:sendingStatus().job};
 });

// Starts a real send: the message and its recipients are written down, messages wait as "queued".
// Nothing has left yet; continueSend then sends them a few at a time.
export const startSend = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>messageInput.parse(input))
 .handler(async({data,context})=>{
   const c=context.supabase;await assertAdmin(c);
   const settings=await readValues(c);
   const {main,row}=messageRow(data,settings);
   const {destinations,groupIds}=await audiencePlan(c,data,data.audience,!whatsappBlock(settings),main);
   if(!destinations.some(d=>d.status==='queued')) throw new Error('Aucun destinataire à qui envoyer ce message automatiquement.');
   const block=planBlock(destinations,settings);
   if(block) throw new Error(block);
   const send=required(checked(await c.from('wedding_sends').insert({...row,group_ids:groupIds,dry_run:false}).select().single()));
   checked(await c.from('wedding_deliveries').insert(destinations.map(d=>({channel:d.channel,destination:d.destination,reason:d.reason,status:d.status,send_id:send.id}))));
   return {sendId:send.id,queued:destinations.filter(d=>d.status==='queued').length};
 });

// Keeps a message to be sent at a chosen time. Its recipients are worked out when that time comes
// (a reminder then goes only to those who still have not answered); the scheduled job sends it.
export const scheduleSend = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>messageInput.extend({at:z.string().datetime(),origin:originInput}).parse(input))
 .handler(async({data,context})=>{
   const c=context.supabase;await assertAdmin(c);
   const at=new Date(data.at).getTime(),now=Date.now();
   if(at<now+60_000) throw new Error('Choisissez une date et une heure à venir.');
   if(at>now+2*366*86_400_000) throw new Error('Choisissez une date à moins de deux ans.');
   const settings=await readValues(c);
   // A message is only kept for later through channels that can send today.
   const blocks={email:emailBlock(settings),whatsapp:whatsappBlock(settings)};
   if(data.channels.every(channel=>blocks[channel])) throw new Error(blocks[data.channels[0]??'email']);
   const {row}=messageRow(data,settings);
   // The groups are found when the time comes; until then the send names those it was written for, if any.
   const send=required(checked(await c.from('wedding_sends').insert({...row,group_ids:data.audience.scope==='groups'?data.audience.groups:[],dry_run:false,scheduled_at:new Date(at).toISOString()}).select().single()));
   // The job has no browser to tell it where the site lives: the address is kept for it.
   checked(await c.from('wedding_settings').update({values:{...valuesObject(settings),site_origin:siteOrigin(data.origin)}}).eq('id',true));
   return {sendId:send.id,at:send.scheduled_at,jobReady:sendingStatus().job};
 });

// Removes a programmed message that has not started to leave.
export const cancelScheduledSend = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({sendId:uuid}).parse(input))
 .handler(async({data,context})=>{
   const c=context.supabase;await assertAdmin(c);
   const send=required(checked(await c.from('wedding_sends').select('id,scheduled_at,dry_run').eq('id',data.sendId).single()));
   const started=checked(await c.from('wedding_deliveries').select('id').eq('send_id',send.id).limit(1))??[];
   if(send.dry_run||!send.scheduled_at||started.length) throw new Error('Ce message a déjà commencé à partir : il ne peut plus être annulé.');
   checked(await c.from('wedding_sends').delete().eq('id',send.id));
   return {cancelled:true};
 });

// Sends the next few waiting messages of a send and says how many remain. Called again and again
// by the administrators' page, so a long list never runs into a time limit, and a send that was
// interrupted can be taken up where it stopped.
export const continueSend = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({sendId:uuid,origin:originInput}).parse(input))
 .handler(async({data,context})=>{
   const c=context.supabase;await assertAdmin(c);
   return processSend(c,data.sendId,siteOrigin(data.origin));
 });

// Puts the messages of a send that failed back in the queue, to be tried again.
export const retrySend = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({sendId:uuid}).parse(input))
 .handler(async({data,context})=>{
   const c=context.supabase;await assertAdmin(c);
   // Each message keeps the note that says who it speaks of: tried again, it says the same thing.
   const failed=checked(await c.from('wedding_deliveries').select('id,reason').eq('send_id',data.sendId).eq('status','failed'))??[];
   for(const delivery of failed) checked(await c.from('wedding_deliveries').update({status:'queued',reason:deliveryNote(delivery.reason)||null}).eq('id',delivery.id).eq('status','failed'));
   return {queued:true};
 });

// Whether the scheduler really calls the site: its key is there, and when it last came. The key
// alone proves nothing; only a visit does.
export const schedulerStatus = createServerFn({method:'GET'}).middleware([requireSupabaseAuth])
 .handler(async({context})=>{
   await assertAdmin(context.supabase);
   const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
   return {key:sendingStatus().job,seenAt:await readJobRun(supabaseAdmin)};
 });

// What the site says of itself to anyone: a title for each page, one sentence, a thumbnail. Public by
// nature (link previews show it before any sign-in), so it is saved apart, by its own function.
export const saveSiteDescription = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({titles:z.partialRecord(z.enum(sitePages),z.string().trim().max(siteTitleLimit)),description:z.string().trim().max(siteDescriptionLimit),image:z.union([z.literal('keep'),z.literal('remove'),z.object({type:z.enum(siteImageTypes),base64:z.string().max(7*1024*1024)})])}).parse(input))
 .handler(async({data,context})=>{
   const c=context.supabase;await assertAdmin(c);
   const current=await readValues(c);
   const before=readSiteDescription(current);
   const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
   let image=before.image, imageType: string=before.imageType;
   if(data.image==='remove') { image='';imageType=''; }
   else if(data.image!=='keep') {
     const {bytes,genuine}=pictureBytes(data.image.type,data.image.base64);
     if(!bytes.length||bytes.length>programmeImageLimit) throw new Error('Image trop volumineuse : 5 Mo maximum.');
     if(!genuine) throw new Error('Le fichier ne correspond pas à une image JPEG, PNG ou WebP.');
     image=`site/${crypto.randomUUID()}`;imageType=data.image.type;
     checked(await supabaseAdmin.storage.from('wedding-private').upload(image,bytes,{contentType:imageType}));
   }
   const titles=Object.fromEntries(Object.entries(data.titles).filter(([,title])=>title));
   // The settings are read again just before writing: another change made meanwhile is kept.
   checked(await c.from('wedding_settings').update({values:{...valuesObject(await readValues(c)),site_description:{titles,description:data.description,image,imageType}}}).eq('id',true));
   if(before.image&&before.image!==image) await supabaseAdmin.storage.from('wedding-private').remove([before.image]);
   forgetSiteInfo();
   return readSiteDescription({site_description:{titles,description:data.description,image,imageType}});
 });

// The two pictures anyone may fetch besides the thumbnail: the illustration shown in every e-mail, and the icon of
// the site. A mailbox or a browser fetches them without any session: they are public by nature and saved apart.
export const savePublicPicture = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({which:z.enum(['mail','icon']),image:z.union([z.literal('remove'),z.object({type:z.enum(siteImageTypes),base64:z.string().max(7*1024*1024)})])}).parse(input))
 .handler(async({data,context})=>{
   const c=context.supabase;await assertAdmin(c);
   const before=readPublicPicture(await readValues(c),data.which);
   const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
   let next:{path:string;type:string}={path:'',type:''};
   if(data.image!=='remove') {
     const {bytes,genuine}=pictureBytes(data.image.type,data.image.base64);
     if(!bytes.length||bytes.length>programmeImageLimit) throw new Error('Image trop volumineuse : 5 Mo maximum.');
     if(!genuine) throw new Error('Le fichier ne correspond pas à une image JPEG, PNG ou WebP.');
     next={path:`${data.which}/${crypto.randomUUID()}`,type:data.image.type};
     checked(await supabaseAdmin.storage.from('wedding-private').upload(next.path,bytes,{contentType:next.type}));
   }
   // The settings are read again just before writing: another change made meanwhile is kept.
   checked(await c.from('wedding_settings').update({values:data.which==='mail'?{...valuesObject(await readValues(c)),mail_image:next}:{...valuesObject(await readValues(c)),site_icon:next}}).eq('id',true));
   // One picture at a time: the e-mails already sent show the new one, or none once it is removed.
   if(before.path&&before.path!==next.path) await supabaseAdmin.storage.from('wedding-private').remove([before.path]);
   if(data.which==='icon') forgetSiteInfo();
   return readPublicPicture({[publicPictures[data.which].setting]:next},data.which);
 });

// Sends a made-up code with the template of the sign-in codes, to prove that WhatsApp accepts it:
// the name, the language, the "copy the code" button. Nothing is signed in with that code.
export const sendTestCode = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({number:z.string().trim().min(4).max(30)}).parse(input))
 .handler(async({data,context})=>{
   const c=context.supabase;await assertAdmin(c);
   const current=await readValues(c);
   const config=readSettings(current);
   if(!whatsappConnected()) throw new Error('WhatsApp Business n’est pas relié au projet.');
   if(!config.codeTemplate) throw new Error('Enregistrez d’abord le nom du modèle des codes de connexion.');
   const language=templateLanguageFor(config,config.defaultLanguage);
   if(!language) throw new Error('Indiquez au moins un code de langue dans Messages → Réglages WhatsApp.');
   const to=normalizeContact('whatsapp',data.number);
   const outcome=await deliverWhatsApp({to,template:config.codeTemplate,language,code:'123456'});
   if(!outcome.ok) throw new Error(outcome.error);
   checked(await c.from('wedding_settings').update({values:{...valuesObject(current),whatsapp_code_verified:true}}).eq('id',true));
   return {to};
 });

// Sends the message being written to the administrator's own address, in one language, so that
// they see it as a guest would. The link opens the page chosen, behind the sign-in.
export const sendMessageTest = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({texts:messageInput.shape.texts,page:z.enum(linkPages),locale:z.enum(['fr','en','ar']),origin:originInput}).parse(input))
 .handler(async({data,context})=>{
   const c=context.supabase;await assertAdmin(c);
   const saved=await readValues(c);
   const config=readSettings(saved);
   if(!config.senderEmail) throw new Error('Enregistrez d’abord l’adresse d’expédition dans « Réglages Emails ».');
   const to=(await c.auth.getUser()).data.user?.email;
   if(!to) throw new Error('Votre adresse e-mail est introuvable.');
   const texts: MessageTexts={};
   for(const locale of messageLocales) { const text=data.texts[locale]; if(text?.body) texts[locale]=text; }
   const words=textFor(texts,data.locale,config.defaultLanguage);
   if(!words.body||!words.subject) throw new Error('Écrivez l’objet et le texte avant de vous envoyer un test.');
   const mail=composeMail({kind:'announcement',page:data.page,personal:false,subject:`[Test] ${words.subject}`,body:words.body,locale:data.locale,link:mailLink(data.page,siteOrigin(data.origin)),coupleNames:config.coupleNames,title:'Famille Exemple',image:mailImageUrl(readMailImage(saved),siteOrigin(config.siteOrigin)||siteOrigin(data.origin))});
   const outcome=await deliverEmail({from:senderLine(config),to,...mail});
   if(!outcome.ok) throw new Error(outcome.error);
   return {to};
 });

// Works out the drives of "Travel and stay" that are missing, from the addresses saved: asked for
// by the page right after it is saved. Only what was worked out is written, under its own key, so
// that the page the administrators edit is never touched. A few addresses at a time: the answer
// says how many are left, and the page asks again.
export const computeTravelDrives = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({origin:originInput,again:z.boolean().default(false)}).parse(input))
 .handler(async({data,context})=>{
   const c=context.supabase;await assertAdmin(c);
   const values=await readValues(c),known=readDrives(values);
   // The lookup is the administrators' choice, made on the page and theirs to undo: off, nothing leaves the site.
   if(!readTravel(values).driveAuto) return {done:0,remaining:0,unknown:[] as string[],problem:'le calcul automatique est désactivé'};
   // Asked again on purpose: every drive is worked out anew, and an address that was not found gets another try.
   const before=data.again?{stays:{},geo:Object.fromEntries(Object.entries(known.geo).filter(([,where])=>where))}:known;
   const report=await fillDrives(readTravel(values),before,{fetch:(url,init)=>fetch(url,init),wait:ms=>new Promise(done=>setTimeout(done,ms)),site:siteOrigin(data.origin)});
   // Read again just before writing: the lookups took a moment, and the page may have been saved meanwhile.
   checked(await c.from('wedding_settings').update({values:{...valuesObject(await readValues(c)),travel_drives:report.drives}}).eq('id',true));
   return {done:report.done,remaining:report.remaining,unknown:report.unknown,problem:report.problem};
 });
// Sends one e-mail to the administrator who asks, from the sending address of the settings.
// When the mail service accepts it, the address is marked as proven: real sends can then be switched on.
export const sendTestEmail = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({origin:originInput}).parse(input))
 .handler(async({data,context})=>{
   const c=context.supabase;await assertAdmin(c);
   const current=await readValues(c);
   const config=readSettings(current);
   if(!config.senderEmail) throw new Error('Enregistrez d’abord l’adresse d’expédition.');
   const account=await c.auth.getUser();
   const to=account.data.user?.email;
   if(!to) throw new Error('Votre adresse e-mail est introuvable.');
   const mail=composeMail({kind:'announcement',subject:'E-mail de test du site du mariage',body:'Ceci est un e-mail de test.\n\nS’il vous parvient, l’adresse d’expédition fonctionne : vous pouvez activer les envois aux invités.',locale:'fr',link:mailLink('card',siteOrigin(data.origin)),coupleNames:config.coupleNames,image:mailImageUrl(readMailImage(current),siteOrigin(config.siteOrigin)||siteOrigin(data.origin))});
   const outcome=await deliverEmail({from:senderLine(config),to,...mail});
   if(!outcome.ok) throw new Error(outcome.error);
   checked(await c.from('wedding_settings').update({values:{...valuesObject(current),sender_verified:true,proven_sender_email:config.senderEmail,site_origin:siteOrigin(data.origin)}}).eq('id',true));
   return {to};
 });

// Sends one WhatsApp message, written with the approved template, to the number the administrator
// gives (their own). When WhatsApp accepts it, the template is marked as proven: automatic WhatsApp
// messages can then be switched on.
export const sendTestWhatsApp = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({number:z.string().trim().min(4).max(30),origin:originInput}).parse(input))
 .handler(async({data,context})=>{
   const c=context.supabase;await assertAdmin(c);
   const current=await readValues(c);
   const config=readSettings(current);
   if(!whatsappConnected()) throw new Error('WhatsApp Business n’est pas relié au projet.');
   if(!config.whatsappTemplate) throw new Error('Enregistrez d’abord le nom du modèle WhatsApp.');
   // The test is written in the site's default language, as most messages will be.
   const language=templateLanguageFor(config,config.defaultLanguage);
   if(!language) throw new Error('Indiquez au moins un code de langue du modèle.');
   const to=normalizeContact('whatsapp',data.number);
   const outcome=await deliverWhatsApp({to,template:config.whatsappTemplate,language,text:'Ceci est un message de test du site du mariage.',link:mailLink('card',siteOrigin(data.origin))});
   if(!outcome.ok) throw new Error(outcome.error);
   checked(await c.from('wedding_settings').update({values:{...valuesObject(current),whatsapp_verified:true,site_origin:siteOrigin(data.origin)}}).eq('id',true));
   return {to};
 });

export const uploadWeddingPhoto=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({groupId:uuid,type:z.enum(['image/jpeg','image/png','image/webp']),base64:z.string().max(21*1024*1024),caption:z.string().max(2000)}).parse(input))
 .handler(async({data,context})=>{
   await assertGroup(context.supabase,data.groupId);
   const {bytes,genuine}=pictureBytes(data.type,data.base64);
   if(!allowedPhoto(data.type,bytes.length)) throw new Error('Photo trop volumineuse ou format non autorisé.');
   if(!genuine) throw new Error('Le fichier ne correspond pas à une photo autorisée.');
   const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
   const path=`photos/${data.groupId}/${crypto.randomUUID()}`;
   checked(await supabaseAdmin.storage.from('wedding-private').upload(path,bytes,{contentType:data.type}));
   const row=await supabaseAdmin.from('wedding_photos').insert({group_id:data.groupId,uploader_id:context.userId,storage_path:path,caption:data.caption});
   if(row.error) { await supabaseAdmin.storage.from('wedding-private').remove([path]);throw new Error(row.error.message); }
   return {saved:true};
 });

// A group's optional note to the couple ("I will only be at the church"). One per group:
// saving again replaces it, and saving an empty text removes it.
export const saveGroupMessage=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({groupId:uuid,text:z.string().trim().max(1000)}).parse(input))
 .handler(async({data,context})=>{
   await assertGroup(context.supabase,data.groupId);
   const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
   const path=`messages/${data.groupId}.txt`;
   if(!data.text) {
     checked(await supabaseAdmin.from('wedding_photos').delete().eq('storage_path',path));
     await supabaseAdmin.storage.from('wedding-private').remove([path]);
     return {saved:true};
   }
   checked(await supabaseAdmin.storage.from('wedding-private').upload(path,new TextEncoder().encode(data.text),{contentType:'text/plain; charset=utf-8',upsert:true}));
   checked(await supabaseAdmin.from('wedding_photos').upsert({group_id:data.groupId,uploader_id:context.userId,storage_path:path,caption:data.text,created_at:new Date().toISOString()},{onConflict:'storage_path'}));
   return {saved:true};
 });

// A picture imported by an administrator for the programme, a place, a lodging or the dress code.
// It is kept in the private storage; the page refers to it once it is saved.
export const uploadProgrammeImage=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({folder:z.enum(['programme','travel','dresscode','seating']).default('programme'),type:z.enum(['image/jpeg','image/png','image/webp']),base64:z.string().max(7*1024*1024)}).parse(input))
 .handler(async({data,context})=>{
   await assertAdmin(context.supabase);
   const {bytes,genuine}=pictureBytes(data.type,data.base64);
   if(!bytes.length||bytes.length>programmeImageLimit) throw new Error('Image trop volumineuse : 5 Mo maximum.');
   if(!genuine) throw new Error('Le fichier ne correspond pas à une image JPEG, PNG ou WebP.');
   const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
   const path=`${data.folder}/${crypto.randomUUID()}`;
   checked(await supabaseAdmin.storage.from('wedding-private').upload(path,bytes,{contentType:data.type}));
   const urls=await programmeImageUrls([path]);
   return {path,url:urls[path]??''};
 });

// Replaces the illustration of the invitation card. The file always keeps the same place, so every
// invitation shows the new picture at once.
export const uploadInvitationArt=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({type:z.enum(['image/jpeg','image/png','image/webp']),base64:z.string().max(7*1024*1024)}).parse(input))
 .handler(async({data,context})=>{
   await assertAdmin(context.supabase);
   const {bytes,genuine}=pictureBytes(data.type,data.base64);
   if(!bytes.length||bytes.length>programmeImageLimit) throw new Error('Image trop volumineuse : 5 Mo maximum.');
   if(!genuine) throw new Error('Le fichier ne correspond pas à une image JPEG, PNG ou WebP.');
   const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
   checked(await supabaseAdmin.storage.from('wedding-private').upload(invitationArtPath,bytes,{contentType:data.type,upsert:true}));
   return {url:await invitationArtUrl()};
 });

// A written memory or anecdote, kept beside the group's photos: the text is the caption,
// and a small text file holds the same words so every row keeps a stored file.
export const shareMemoryNote=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({groupId:uuid,text:z.string().trim().min(1).max(2000)}).parse(input))
 .handler(async({data,context})=>{
   await assertGroup(context.supabase,data.groupId);
   const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
   const path=`notes/${data.groupId}/${crypto.randomUUID()}.txt`;
   checked(await supabaseAdmin.storage.from('wedding-private').upload(path,new TextEncoder().encode(data.text),{contentType:'text/plain; charset=utf-8'}));
   const row=await supabaseAdmin.from('wedding_photos').insert({group_id:data.groupId,uploader_id:context.userId,storage_path:path,caption:data.text});
   if(row.error) { await supabaseAdmin.storage.from('wedding-private').remove([path]);throw new Error(row.error.message); }
   return {saved:true};
 });

export const issueInvitation = createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((input:unknown)=>z.object({id:uuid}).parse(input))
 .handler(async({data,context})=>{
   await assertAdmin(context.supabase);
   const token=await issuePersonalToken(context.supabase,data.id);
   // The link as it is handed out: short (the group's name and four characters) unless the settings say otherwise.
   const recipient=required(checked(await context.supabase.from('invitation_recipients').select('group_id').eq('id',data.id).single()));
   const group=required(checked(await context.supabase.from('invitation_groups').select('display_name').eq('id',recipient.group_id).single()));
   const short=readSettings(await readValues(context.supabase)).shortLinks;
   return {token,path:linkPath({token,groupName:group.display_name,short})};
 });
// The session a personal link opens, once the link is known to be this recipient's current one. The exchange is made
// on a client of its own: a guest session is never installed on the shared privileged client.
async function linkSession(recipient:{id:string;sign_in_email:string;user_id:string|null;access_valid_after:string},hash:string) {
   const unavailable=new Error('Invitation indisponible.');
   if(!recipient.user_id) throw unavailable;
   const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
   const delay=new Date(recipient.access_valid_after).getTime()-Date.now();
   if(delay>0&&delay<=1000) await new Promise(resolve=>setTimeout(resolve,delay+10));
   const generated=await supabaseAdmin.auth.admin.generateLink({type:'magiclink',email:recipient.sign_in_email});
   if(generated.error || !generated.data.properties?.hashed_token) throw unavailable;
   const {createClient}=await import('@supabase/supabase-js');
   const url=process.env['SUPABASE_URL'],key=process.env['SUPABASE_PUBLISHABLE_KEY'];
   if(!url||!key)throw unavailable;
   const exchangeClient=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
   const verified=await exchangeClient.auth.verifyOtp({type:'magiclink',token_hash:generated.data.properties.hashed_token});
   if(verified.error || !verified.data.session || verified.data.user?.id!==recipient.user_id) throw unavailable;
   const stillValid=checked(await supabaseAdmin.from('invitation_recipients').select('id').eq('id',recipient.id).eq('token_hash',hash).eq('user_id',recipient.user_id).is('revoked_at',null).maybeSingle());
   if(!stillValid)throw unavailable;
   return {access_token:verified.data.session.access_token,refresh_token:verified.data.session.refresh_token};
}
export const claimInvitation=createServerFn({method:'POST'})
 .inputValidator((input:unknown)=>z.object({token:z.string().regex(/^[a-f0-9]{64}$/)}).parse(input))
 .handler(async({data})=>{
   const hash=await linkFingerprint(data.token);
   const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
   const recipient=checked(await supabaseAdmin.from('invitation_recipients').select('id,sign_in_email,user_id,revoked_at,access_valid_after').eq('token_hash',hash).is('revoked_at',null).maybeSingle());
   if(!recipient?.user_id) throw new Error('Invitation indisponible.');
   return linkSession(recipient,hash);
 });
// A personal link in its short form: the group's name as an address writes it, and four characters. Which access it
// stands for, and how wrong tries are counted, is worked out with the sending; here the session is opened.
export const claimShortLink=createServerFn({method:'POST'})
 .inputValidator((input:unknown)=>z.object({group:z.string().max(60).regex(groupSlugPattern),code:z.string().regex(shortCodePattern)}).parse(input))
 .handler(async({data})=>{
   const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
   const holder=await shortLinkHolder(supabaseAdmin,data.group,data.code);
   if(!holder) throw new Error('Invitation indisponible.');
   return linkSession(holder,holder.token_hash);
 });
// Whose space a number opens, read with the privileged client since nobody is signed in yet.
// The number must be one a group gave with its agreement, and belong to that group only.
async function recipientOfNumber(admin:Client,number:string) {
  const contacts=checked(await admin.from('wedding_contacts').select('group_id,channel,destination,consent_at,opted_out').eq('channel','whatsapp').eq('destination',number)) ?? [];
  const groupIds=[...new Set(contacts.map(c=>c.group_id))];
  if(groupIds.length!==1) return undefined;
  const groupId=groupIds[0] ?? '';
  const [guests,recipients]=await Promise.all([admin.from('wedding_guests').select('id,group_id,name,email,whatsapp').eq('group_id',groupId),admin.from('invitation_recipients').select('id,group_id,name,sign_in_email,recipient_slot,user_id,preferred_language').eq('group_id',groupId).is('revoked_at',null)]);
  return recipientForNumber({number,contacts,guests:checked(guests) ?? [],recipients:checked(recipients) ?? []});
}
// Whose space an e-mail address opens, read with the privileged client since nobody is signed in yet: the access of
// the head of family whose address it is, or the access of the group of the guest whose address it is.
async function recipientOfEmail(admin:Client,email:string) {
  const columns='id,group_id,name,sign_in_email,recipient_slot,user_id,preferred_language';
  const own=checked(await admin.from('invitation_recipients').select(columns).eq('sign_in_email',email).is('revoked_at',null).maybeSingle());
  if(own) return own;
  const guests=checked(await admin.from('wedding_guests').select('group_id,email').eq('email',email)) ?? [];
  const groupIds=[...new Set(guests.map(g=>g.group_id))];
  if(groupIds.length!==1) return undefined;
  const recipients=checked(await admin.from('invitation_recipients').select(columns).eq('group_id',groupIds[0] ?? '').is('revoked_at',null)) ?? [];
  return recipientForEmail({email,guests,recipients});
}
// A sign-in code, asked for with the e-mail address of the invitation or with a phone number the
// group gave. By e-mail the code leaves through the mail service; by phone, on WhatsApp.
export const requestGuestCode=createServerFn({method:'POST'})
 .inputValidator((input:unknown)=>z.union([z.object({email:z.string().email()}),z.object({phone:z.string().trim().min(4).max(40)})]).parse(input))
 .handler(async({data})=>{
   const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
   // What a visitor learns when something behind the site does not answer: that it did not work, and a
   // short reference (which part, and the network's error code if any) to pass on. The detail stays in the server's log.
   const unavailable=(part:string,detail:string|undefined)=>{console.error(`Guest code [${part}]: ${detail??'no answer'}`);return {status:'unavailable' as const,ref:[part,networkErrorCode(detail??'')].filter(Boolean).join(' ')};};
   const readSaved=()=>supabaseAdmin.from('wedding_settings').select('values').single();
   let saved=await readSaved();
   // The network did not find the database: one more try before giving up.
   if(saved.error&&networkErrorCode(saved.error.message)) saved=await readSaved();
   if(saved.error) return unavailable('base',saved.error.message);
   const settings=saved.data.values;
   const config=settings&&typeof settings==='object'&&!Array.isArray(settings)?settings:{};
   // This form is open to anyone and each code is a message sent: requests are counted by address or number, and
   // for the whole site. Past the limit of the hour, nothing is sent and the visitor is asked to wait.
   const asked='phone' in data?phoneNumber(data.phone):data.email;
   try { if(asked&&!await mayAskCode(supabaseAdmin,asked)) return {status:'wait' as const}; }
   catch(error) { return unavailable('base',error instanceof Error?error.message:undefined); }
   if('phone' in data) {
     const number=phoneNumber(data.phone);
     if(!number) return {status:'invalid' as const};
     const wanted=readSettings(settings);
     if(phoneCodeBlock(wanted,whatsappConnected())) return {status:'setup_required' as const};
     let holder:Awaited<ReturnType<typeof recipientOfNumber>>;
     try { holder=await recipientOfNumber(supabaseAdmin,number); }
     catch(error) { return unavailable('base',error instanceof Error?error.message:undefined); }
     // The same answer whether the number is known or not: this form is open to anyone.
     if(!holder) return {status:'sent' as const};
     let userId=holder.user_id;
     if(!userId) {
       try { userId=await recipientAccount(holder); checked(await supabaseAdmin.from('invitation_recipients').update({user_id:userId}).eq('id',holder.id).is('user_id',null)); }
       catch(error) { return unavailable('compte',error instanceof Error?error.message:undefined); }
     }
     // One code a minute for an account: each one is a message WhatsApp bills.
     const account=await supabaseAdmin.auth.admin.getUserById(userId);
     if(codeTooSoon(account.data.user?.recovery_sent_at)) return {status:'sent' as const};
     const generated=await supabaseAdmin.auth.admin.generateLink({type:'magiclink',email:holder.sign_in_email});
     const code=generated.data.properties?.email_otp;
     if(generated.error || !code) return unavailable('code',generated.error?.message);
     const language=(['fr','en','ar'] as const).find(l=>l===holder.preferred_language) ?? wanted.defaultLanguage;
     const outcome=await deliverWhatsApp({to:number,template:wanted.codeTemplate,language:templateLanguageFor(wanted,language),code});
     if(!outcome.ok) return unavailable('WhatsApp',outcome.error);
     return {status:'sent' as const};
   }
   if(config['sender_verified']!==true || config['access_email_enabled']!==true || typeof config['sender_email']!=='string') return {status:'setup_required' as const};
   if(!process.env['LOVABLE_API_KEY'] || !process.env['RESEND_API_KEY']) return {status:'setup_required' as const};
   const address=data.email.trim().toLowerCase();
   let recipient:Awaited<ReturnType<typeof recipientOfEmail>>;
   try { recipient=await recipientOfEmail(supabaseAdmin,address); }
   catch(error) { return unavailable('base',error instanceof Error?error.message:undefined); }
   if(!recipient) return {status:'unknown' as const};
   // An invited address whose personal link was never issued has no sign-in account yet: it gets one now,
   // so the code works for every invited address and not only for those already sent a link.
   if(!recipient.user_id) {
     try { checked(await supabaseAdmin.from('invitation_recipients').update({user_id:await recipientAccount(recipient)}).eq('id',recipient.id).is('user_id',null)); }
     catch(error) { return unavailable('compte',error instanceof Error?error.message:undefined); }
   }
   const generated=await supabaseAdmin.auth.admin.generateLink({type:'magiclink',email:recipient.sign_in_email});
   const code=generated.data.properties?.email_otp;
   if(generated.error || !code) return unavailable('code',generated.error?.message);
   // The code goes to the address that asked for it: the guest's own, even when the space it opens is their group's.
   const wanted=readSettings(settings);
   const language=(['fr','en','ar'] as const).find(l=>l===recipient.preferred_language) ?? wanted.defaultLanguage;
   const words=codeMailWords(language);
   const mail=composeMail({kind:'announcement',subject:words.subject,body:`${words.body}\n\n${words.expires}`,locale:language,code,coupleNames:wanted.coupleNames,image:mailImageUrl(readMailImage(settings),siteOrigin(wanted.siteOrigin))});
   const outcome=await deliverEmail({from:senderLine(wanted),to:address,...mail});
   if(!outcome.ok) return unavailable('e-mail',outcome.unreachable?`error code: ${outcome.network??''}`:outcome.error);
   return {status:'sent' as const};
 });
// The code received by e-mail opens the space of the person that address stands for: a head of family's own access,
// or for any other guest the access of their group. The code is checked here, on a client of its own, and only the
// session comes back.
export const verifyGuestEmailCode=createServerFn({method:'POST'})
 .inputValidator((input:unknown)=>z.object({email:z.string().email(),code:z.string().trim().regex(/^\d{6,10}$/)}).parse(input))
 .handler(async({data})=>{
   const refused=new Error('Code incorrect ou expiré.');
   const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
   const address=data.email.trim().toLowerCase();
   const holder=await recipientOfEmail(supabaseAdmin,address);
   if(!holder?.user_id) throw refused;
   const account={email:holder.sign_in_email,userId:holder.user_id};
   // A few wrong codes within the hour and the address waits: six digits are not guessed one after the other.
   const session=await guardedCode(supabaseAdmin,address,()=>codeSession({...account,code:data.code}));
   if(!session) throw refused;
   return session;
 });
// The code received by phone opens the space of the person that number stands for. The browser never
// learns which address that is: the code is checked here, on a client of its own, and only the session comes back.
export const verifyGuestPhoneCode=createServerFn({method:'POST'})
 .inputValidator((input:unknown)=>z.object({phone:z.string().trim().min(4).max(40),code:z.string().trim().regex(/^\d{6,10}$/)}).parse(input))
 .handler(async({data})=>{
   const refused=new Error('Code incorrect ou expiré.');
   const number=phoneNumber(data.phone);
   if(!number) throw refused;
   const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
   const saved=checked(await supabaseAdmin.from('wedding_settings').select('values').single());
   if(phoneCodeBlock(readSettings(saved?.values),whatsappConnected())) throw refused;
   const holder=await recipientOfNumber(supabaseAdmin,number);
   if(!holder?.user_id) throw refused;
   const account={email:holder.sign_in_email,userId:holder.user_id};
   // A few wrong codes within the hour and the number waits: six digits are not guessed one after the other.
   const session=await guardedCode(supabaseAdmin,number,()=>codeSession({...account,code:data.code}));
   if(!session) throw refused;
   return session;
 });
