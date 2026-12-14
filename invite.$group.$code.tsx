import { createFileRoute,useNavigate } from '@tanstack/react-router';
import { siteHead } from '@/lib/site-description';
import { siteInfoOnce } from '@/lib/site.functions';
import { useState,useEffect,useRef } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { claimShortLink } from '@/lib/wedding.functions';
import { linkTarget } from '@/lib/mail';
import { armEnvelope } from '@/lib/envelope';
import { supabase } from '@/integrations/supabase/client';
import { PublicPostcard } from '@/components/public-postcard';
import { Button } from '@/components/ui/button';
// A personal link in its short form: the group's name, then four characters. The page itself asks for the session:
// a link preview, which only reads the page, opens nothing and uses up no try.
export const Route=createFileRoute('/invite/$group/$code')({ssr:false,head:async()=>({meta:siteHead('link',await siteInfoOnce())}),component:ShortLink});
function ShortLink(){
 const {group,code}=Route.useParams(),claim=useServerFn(claimShortLink),navigate=useNavigate(),cache=useQueryClient();
 const [error,setError]=useState(false);
 const exchange=useRef<{key:string;promise:ReturnType<typeof claim>}|null>(null);
 useEffect(()=>{
  let active=true;
  const key=`${group}/${code}`;
  // Capitals typed by hand are forgiven; anything else that is not a link is refused without asking.
  if(exchange.current?.key!==key)exchange.current={key,promise:claim({data:{group:group.toLowerCase(),code:code.toLowerCase()}})};
  const pending=exchange.current.promise;
  void(async()=>{try{
   const session=await pending;if(!active)return;
   localStorage.removeItem('wedding-seating');await cache.cancelQueries();cache.clear();
   const {error}=await supabase.auth.setSession(session);if(error)throw error;
   // The link may name the page it was sent for ("#replies"): the reader lands there, signed in.
   const target=linkTarget(window.location.hash);
   // A link to the card itself arrives as a sealed envelope, which the reader opens.
   if(target==='/invitation')armEnvelope();
   window.location.replace(target);
  }catch{if(active)setError(true);}})();
  return()=>{active=false;};
 },[group,code,claim,cache]);
 return <><PublicPostcard/>{error&&<div className="fixed inset-x-0 bottom-20 mx-6 bg-background p-5 text-center"><p className="text-sm">Ce lien n’est plus disponible. Vous pouvez retrouver votre invitation avec un code reçu par e-mail ou par téléphone.</p><Button variant="link" onClick={()=>navigate({to:'/'})}>Retrouver mon invitation</Button></div>}</>;
}
