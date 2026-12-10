import { createFileRoute } from '@tanstack/react-router';
import { siteHead } from '@/lib/site-description';
import { siteInfoOnce } from '@/lib/site.functions';
import { InvitationPage } from '@/components/guest-invitation';
export const Route=createFileRoute('/invitation')({ssr:false,head:async()=>({meta:siteHead('card',await siteInfoOnce())}),component:InvitationPage});
