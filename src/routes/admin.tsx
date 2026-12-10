import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Suspense } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AdminAccess, AdminSecondStep } from "@/components/admin-access";
import { AdminDashboard, AdminTop } from "@/components/admin-dashboard";
import { adminIdentity } from "@/lib/admin.functions";
import { supabase } from "@/integrations/supabase/client";

// This public access portal reveals no private data until the authenticated
// server identity check and MFA-protected overview both succeed.
export const Route = createFileRoute("/admin")({
  ssr: false,
  head:()=>({meta:[{title:"Administration | Invitation privée"},{name:"description",content:"Accès personnel sécurisé à l’administration."},{property:"og:title",content:"Administration | Invitation privée"},{property:"og:description",content:"Accès personnel sécurisé à l’administration."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"},{name:"robots",content:"noindex, nofollow, noarchive"}]}),
  component:AdminPortal,
});

/**
 * The second step was switched off in the settings and is asked for all the same: the rule is
 * kept by the database, which follows the setting only once its update was run. Said here, where
 * the administrator meets it, with what to do.
 */
function SecondStepNotice() {
  return <section className="mx-auto mt-10 w-full max-w-md border-l-2 border-stationery-gold pl-4 text-sm leading-6" role="note" aria-label="Seconde vérification désactivée dans les réglages">
    <p className="font-medium">La seconde vérification est désactivée dans les réglages, mais la base de données la demande encore.</p>
    <p className="mt-2 text-muted-foreground">Le réglage n’est suivi qu’après une mise à jour de la base, à faire une seule fois : dans Supabase → SQL Editor, exécutez le fichier <span className="font-medium text-foreground">lp27-supabase-4-seconde-verification.sql</span>. D’ici là, le code de votre application d’authentification reste demandé ci-dessous.</p>
  </section>;
}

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
  // Signed in as an administrator: the notebook brings its own frame, with the side menu.
  if (identity.data && !identity.data.needsMfa)
    return <Suspense fallback={<div className="admin-shell" data-plain><AdminTop /><main className="admin-page"><p role="status" className="py-20 text-center">Ouverture du carnet…</p></main></div>}><AdminDashboard email={identity.data.email} signOut={signOut} /></Suspense>;
  return <div className="admin-shell" data-plain>
    <AdminTop end={identity.data ? <button type="button" className="admin-account-button" onClick={signOut}><LogOut aria-hidden="true" />Déconnexion</button> : undefined} />
    <main className="admin-page">
      {identity.isPending ? <p role="status" className="py-20 text-center text-muted-foreground">Vérification de votre accès…</p> : identity.error ? <section className="mx-auto max-w-md py-20"><h1 className="font-display text-3xl">Accès réservé</h1><p role="alert" className="mt-4 text-sm text-muted-foreground">Cet accès n’est pas administrateur.</p><Button className="mt-6" onClick={signOut}>Changer de compte</Button></section> : !identity.data ? <AdminAccess /> : <>{identity.data.stepSwitchedOff && <SecondStepNotice />}<AdminSecondStep /></>}
    </main>
  </div>;
}
