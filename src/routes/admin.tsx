import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Suspense } from "react";
import { LogOut, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AdminAccess, AdminSecondStep } from "@/components/admin-access";
import { AdminDashboard } from "@/components/admin-dashboard";
import { adminIdentity } from "@/lib/admin.functions";
import { supabase } from "@/integrations/supabase/client";

// This public access portal reveals no private data until the authenticated
// server identity check and MFA-protected overview both succeed.
export const Route = createFileRoute("/admin")({
  ssr: false,
  head:()=>({meta:[{title:"Administration | Invitation privée"},{name:"description",content:"Accès personnel sécurisé à l’administration."},{property:"og:title",content:"Administration | Invitation privée"},{property:"og:description",content:"Accès personnel sécurisé à l’administration."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"},{name:"robots",content:"noindex, nofollow, noarchive"}]}),
  component:AdminPortal,
});

function AdminPortal() {
  const fetchIdentity = useServerFn(adminIdentity);
  const cache = useQueryClient();
  const identity = useQuery({queryKey:["admin-identity"],retry:false,queryFn:async()=>{
    const {data} = await supabase.auth.getUser();
    if(!data.user)return null;
    return fetchIdentity();
  }});
  async function signOut() {
    await cache.cancelQueries();cache.clear();await supabase.auth.signOut();
    await cache.invalidateQueries({queryKey:["admin-identity"]});
  }
  return <main className="min-h-svh bg-background px-6 sm:px-12">
    <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 border-b py-5">
      <Button variant="ghost" asChild className="px-0"><Link to="/"><ArrowLeft />Le jardin</Link></Button>
      {identity.data && <Button variant="ghost" onClick={signOut}><LogOut />Déconnexion</Button>}
    </header>
    {identity.isPending ? <p role="status" className="py-20 text-center text-muted-foreground">Vérification de votre accès…</p> : identity.error ? <section className="mx-auto max-w-md py-20"><h1 className="font-display text-3xl">Accès réservé</h1><p role="alert" className="mt-4 text-sm text-muted-foreground">Cet accès n’est pas administrateur.</p><Button className="mt-6" onClick={signOut}>Changer de compte</Button></section> : !identity.data ? <AdminAccess /> : identity.data.needsMfa ? <AdminSecondStep /> : <Suspense fallback={<p role="status" className="py-20 text-center">Ouverture du carnet…</p>}><AdminDashboard email={identity.data.email} /></Suspense>}
  </main>;
}