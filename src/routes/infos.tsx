import { createFileRoute } from '@tanstack/react-router';
import { siteHead } from '@/lib/site-description';
import { siteInfoOnce } from '@/lib/site.functions';
import { InvitationPage } from '@/components/guest-invitation';
export const Route=createFileRoute('/infos')({ssr:false,head:async()=>({meta:siteHead('infos',await siteInfoOnce())}),component:()=> <InvitationPage section="travel"/>});
