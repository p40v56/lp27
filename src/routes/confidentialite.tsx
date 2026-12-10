import { createFileRoute } from '@tanstack/react-router';
import { siteHead } from '@/lib/site-description';
import { siteInfoOnce } from '@/lib/site.functions';
import { InvitationPage } from '@/components/guest-invitation';
export const Route=createFileRoute('/confidentialite')({ssr:false,head:async()=>({meta:siteHead('privacy',await siteInfoOnce())}),component:()=> <InvitationPage section="privacy"/>});
