import { createFileRoute,useNavigate } from '@tanstack/react-router';
import { useState,useEffect,useRef } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { claimInvitation } from '@/lib/wedding.functions';
import { linkTarget } from '@/lib/mail';
import { supabase } from '@/integrations/supabase/client';
import { PublicPostcard } from '@/components/public-postcard';
import { Button } from '@/components/ui/button';
export const Route=createFileRoute('/lien/$token')({ssr:false,head:()=>({meta:[{title:'Une invitation pour vous | Invitation privée'},{name:'description',content:'Un jardin à partager. Accès privé sur invitation.'},{property:'og:title',content:'Une invitation pour vous | Invitation privée'},{property:'og:description',content:'Un jardin à partager. Accès privé sur invitation.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex, nofollow, noarchive'}]}),component:PersonalLink});
function PersonalLink(){
 const {token}=Route.useParams(),claim=useServerFn(claimInvitation),navigate=useNavigate(),cache=useQueryClient();
 const [error,setError]=useState(false);
 const exchange=useRef<{token:string;promise:ReturnType<typeof claim>}|null>(null);
 useEffect(()=>{
  let active=true;
  if(exchange.current?.token!==token)exchange.current={token,promise:claim({data:{token}})};
  const pending=exchange.current.promise;
  void(async()=>{try{
   const session=await pending;if(!active)return;
   localStorage.removeItem('wedding-seating');await cache.cancelQueries();cache.clear();
   const {error}=await supabase.auth.setSession(session);if(error)throw error;
   // The link may name the page it was sent for ("#replies"): the reader lands there, signed in.
   window.location.replace(linkTarget(window.location.hash));
  }catch{if(active)setError(true);}})();
  return()=>{active=false;};
 },[token,claim,cache]);
 return <><PublicPostcard/>{error&&<div className="fixed inset-x-0 bottom-20 mx-6 bg-background p-5 text-center"><p className="text-sm">Ce lien n’est plus disponible.</p><Button variant="link" onClick={()=>navigate({to:'/'})}>Retrouver mon invitation</Button></div>}</>;
}
