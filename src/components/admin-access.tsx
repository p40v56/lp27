import { useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { KeyRound, ShieldCheck, ArrowRight, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { requestAdminCode } from "@/lib/admin.functions";

export function AdminAccess() {
  const sendCode = useServerFn(requestAdminCode);
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      if (!sent) {
        const result = await sendCode({ data: { email } });
        if (result.status === "setup_required") {
          setMessage("Le service d’e-mail n’est pas connecté au projet : aucun code ne peut être envoyé pour l’instant.");
        } else { setSent(true); setMessage("Si cette adresse correspond à un administrateur, un code lui a été envoyé."); }
      } else {
        const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "magiclink" });
        if (error) throw new Error("Ce code est incorrect ou expiré.");
        await queryClient.invalidateQueries({ queryKey: ["admin-identity"] });
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "La connexion a échoué."); }
    finally { setBusy(false); }
  }
  return <div className="mx-auto w-full max-w-md py-14 sm:py-24">
    <KeyRound className="mb-7 size-7 text-stationery-gold" aria-hidden="true" />
    <p className="mb-3 text-xs uppercase text-muted-foreground">Espace réservé</p>
    <h1 className="font-display text-4xl sm:text-5xl">Administration</h1>
    <p className="mt-4 text-sm leading-6 text-muted-foreground">Connexion avec votre adresse personnelle.</p>
    <form onSubmit={submit} className="mt-9 space-y-6">
      <div className="space-y-2"><label htmlFor="admin-email" className="text-sm">Adresse e-mail</label><Input id="admin-email" type="email" autoComplete="email" required value={email} disabled={sent} onChange={e => setEmail(e.target.value)} className="h-12" /></div>
      {sent && <div className="space-y-2"><label htmlFor="admin-code" className="text-sm">Code reçu par e-mail</label><Input id="admin-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,8}" required value={code} onChange={e=>setCode(e.target.value)} className="h-12" /></div>}
      <Button className="h-12 w-full" disabled={busy}>{busy ? <LoaderCircle className="animate-spin motion-reduce:animate-none" /> : <ArrowRight />}{sent ? "Vérifier mon code" : "Recevoir mon code"}</Button>
      {sent && <Button type="button" variant="link" onClick={()=>{setSent(false);setCode("");setMessage("");}}>Changer d’adresse</Button>}
      {message && <p role="status" className="border-l-2 border-stationery-gold pl-4 text-sm leading-6 text-muted-foreground">{message}</p>}
    </form>
  </div>;
}

export function AdminSecondStep() {
  const queryClient = useQueryClient();
  const [factorId, setFactorId] = useState("");
  const [qr, setQr] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function prepare() {
    setBusy(true); setMessage("");
    try {
      const { data: factors, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      const existing = factors.totp.find(f=>f.status === "verified");
      if (existing) { setFactorId(existing.id); return; }
      for (const factor of factors.all.filter(f=>f.status === "unverified")) await supabase.auth.mfa.unenroll({factorId:factor.id});
      const { data: enrolled, error: enrollError } = await supabase.auth.mfa.enroll({factorType:"totp",friendlyName:"Administration du mariage",issuer:"Invitation privée"});
      if (enrollError) throw enrollError;
      setFactorId(enrolled.id); setQr(enrolled.totp.qr_code);
    } catch(error) { setMessage(error instanceof Error ? error.message : "La vérification ne peut pas être préparée."); }
    finally { setBusy(false); }
  }
  async function verify(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({factorId,code});
      if(error) throw new Error("Le code de vérification est incorrect ou expiré.");
      setQr(""); setCode("");
      await queryClient.invalidateQueries({queryKey:["admin-identity"]});
    } catch(error) { setMessage(error instanceof Error ? error.message : "La vérification a échoué."); }
    finally { setBusy(false); }
  }
  return <section className="mx-auto w-full max-w-md py-14 sm:py-24">
    <ShieldCheck className="mb-7 size-8 text-stationery-gold" />
    <h1 className="font-display text-4xl">Seconde vérification</h1>
    <p className="mt-4 text-sm leading-6 text-muted-foreground">Utilisez votre application d’authentification pour protéger cet accès personnel.</p>
    {!factorId ? <Button onClick={prepare} disabled={busy} className="mt-8 h-12">{busy ? "Préparation…" : "Continuer"}<ArrowRight /></Button> : <form onSubmit={verify} className="mt-8 space-y-5">
      {qr && <><img src={qr} alt="QR code à scanner dans votre application d’authentification" className="mx-auto size-52" /><p className="text-sm text-muted-foreground">Scannez ce code, puis saisissez les six chiffres affichés.</p></>}
      <label htmlFor="mfa-code" className="block text-sm">Code de vérification</label><Input id="mfa-code" value={code} onChange={e=>setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required className="h-12" />
      <Button className="h-12 w-full" disabled={busy}>Ouvrir mon espace<ArrowRight /></Button>
    </form>}
    {message && <p role="alert" className="mt-5 text-sm text-destructive">{message}</p>}
  </section>;
}