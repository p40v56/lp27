import { useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { KeyRound, ShieldCheck, ArrowRight, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { requestAdminCode, verifyAdminPhoneCode } from "@/lib/admin.functions";
import { SignInChoice } from "@/components/sign-in-choice";
import type { SignInMethod } from "@/lib/sign-in";

const methodLabels = {
  email: "Code par e-mail",
  phone: "Code par téléphone",
  password: "Mot de passe",
};

/**
 * The administrators' sign-in. They choose how: a code sent to their address,
 * a code sent on WhatsApp to the number they recorded in the settings, or the
 * password they set there. The second step, when it is required, comes after
 * any of the three.
 */
export function AdminAccess() {
  const sendCode = useServerFn(requestAdminCode);
  const verifyPhone = useServerFn(verifyAdminPhoneCode);
  const queryClient = useQueryClient();
  const [method, setMethod] = useState<SignInMethod>("email");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const byPhone = method === "phone";
  function reset() {
    setSent(false);
    setCode("");
    setPassword("");
    setMessage("");
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (method === "password") {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (error) throw new Error("Adresse ou mot de passe incorrect.");
        await queryClient.invalidateQueries({ queryKey: ["admin-identity"] });
      } else if (!sent) {
        const result = await sendCode({ data: byPhone ? { phone: phone.trim() } : { email } });
        if (result.status === "setup_required")
          setMessage(
            byPhone
              ? "Le code par téléphone n’est pas activé : utilisez le code par e-mail, puis activez-le dans Réglages."
              : "Le service d’e-mail n’est pas connecté au projet : aucun code ne peut être envoyé pour l’instant.",
          );
        else if (result.status === "invalid")
          setMessage(
            "Numéro invalide : écrivez-le au format international, par exemple +33 6 12 34 56 78.",
          );
        else {
          setSent(true);
          setMessage(
            byPhone
              ? "Si ce numéro est celui d’un administrateur, un code vient d’y être envoyé sur WhatsApp."
              : "Si cette adresse correspond à un administrateur, un code lui a été envoyé.",
          );
        }
      } else if (byPhone) {
        // The code is checked behind the site, which alone knows whose number this is.
        const session = await verifyPhone({
          data: { phone: phone.trim(), code: code.trim() },
        }).catch(() => null);
        if (!session || (await supabase.auth.setSession(session)).error)
          throw new Error("Ce code est incorrect ou expiré.");
        await queryClient.invalidateQueries({ queryKey: ["admin-identity"] });
      } else {
        const { error } = await supabase.auth.verifyOtp({
          email,
          token: code.trim(),
          type: "magiclink",
        });
        if (error) throw new Error("Ce code est incorrect ou expiré.");
        await queryClient.invalidateQueries({ queryKey: ["admin-identity"] });
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "La connexion a échoué.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto w-full max-w-md py-14 sm:py-20">
      <KeyRound className="mb-7 size-7 text-stationery-gold" aria-hidden="true" />
      <p className="mb-3 text-xs uppercase text-muted-foreground">Espace réservé</p>
      <h1 className="font-display text-4xl sm:text-5xl">Administration</h1>
      <form onSubmit={submit} className="mt-9 space-y-6">
        <SignInChoice
          legend="Comment souhaitez-vous vous connecter ?"
          labels={methodLabels}
          value={method}
          disabled={busy}
          onChange={(next) => {
            reset();
            setMethod(next);
          }}
        />
        {byPhone ? (
          <div className="space-y-2">
            <label htmlFor="admin-phone" className="text-sm">
              Numéro de téléphone
            </label>
            <Input
              id="admin-phone"
              type="tel"
              autoComplete="tel"
              placeholder="+33 6 12 34 56 78"
              required
              value={phone}
              disabled={sent}
              onChange={(e) => setPhone(e.target.value)}
              className="h-12"
            />
            <p className="text-xs text-muted-foreground">
              Le numéro WhatsApp enregistré pour votre compte dans Réglages.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <label htmlFor="admin-email" className="text-sm">
              Adresse e-mail
            </label>
            <Input
              id="admin-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              disabled={sent}
              onChange={(e) => setEmail(e.target.value)}
              className="h-12"
            />
          </div>
        )}
        {method === "password" && (
          <div className="space-y-2">
            <label htmlFor="admin-password" className="text-sm">
              Mot de passe
            </label>
            <Input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-12"
            />
            <p className="text-xs text-muted-foreground">
              Celui que vous avez défini dans Réglages. Sans mot de passe défini, utilisez un code.
            </p>
          </div>
        )}
        {sent && method !== "password" && (
          <div className="space-y-2">
            <label htmlFor="admin-code" className="text-sm">
              {byPhone ? "Code reçu sur WhatsApp" : "Code reçu par e-mail"}
            </label>
            <Input
              id="admin-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6,8}"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="h-12"
            />
          </div>
        )}
        <Button className="h-12 w-full" disabled={busy}>
          {busy ? (
            <LoaderCircle className="animate-spin motion-reduce:animate-none" />
          ) : (
            <ArrowRight />
          )}
          {method === "password"
            ? "Ouvrir mon espace"
            : sent
              ? "Vérifier mon code"
              : "Recevoir mon code"}
        </Button>
        {sent && method !== "password" && (
          <Button type="button" variant="link" onClick={reset}>
            {byPhone ? "Changer de numéro" : "Changer d’adresse"}
          </Button>
        )}
        {message && (
          <p
            role="status"
            className="border-l-2 border-stationery-gold pl-4 text-sm leading-6 text-muted-foreground"
          >
            {message}
          </p>
        )}
      </form>
    </div>
  );
}

export function AdminSecondStep() {
  const queryClient = useQueryClient();
  const [factorId, setFactorId] = useState("");
  const [qr, setQr] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function prepare() {
    setBusy(true);
    setMessage("");
    try {
      const { data: factors, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      const existing = factors.totp.find((f) => f.status === "verified");
      if (existing) {
        setFactorId(existing.id);
        return;
      }
      for (const factor of factors.all.filter((f) => f.status === "unverified"))
        await supabase.auth.mfa.unenroll({ factorId: factor.id });
      const { data: enrolled, error: enrollError } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Administration du mariage",
        issuer: "Invitation privée",
      });
      if (enrollError) throw enrollError;
      setFactorId(enrolled.id);
      setQr(enrolled.totp.qr_code);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "La vérification ne peut pas être préparée.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function verify(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
      if (error) throw new Error("Le code de vérification est incorrect ou expiré.");
      setQr("");
      setCode("");
      await queryClient.invalidateQueries({ queryKey: ["admin-identity"] });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "La vérification a échoué.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mx-auto w-full max-w-md py-14 sm:py-24">
      <ShieldCheck className="mb-7 size-8 text-stationery-gold" />
      <h1 className="font-display text-4xl">Seconde vérification</h1>
      <p className="mt-4 text-sm leading-6 text-muted-foreground">
        Utilisez votre application d’authentification pour protéger cet accès personnel.
      </p>
      {!factorId ? (
        <Button onClick={prepare} disabled={busy} className="mt-8 h-12">
          {busy ? "Préparation…" : "Continuer"}
          <ArrowRight />
        </Button>
      ) : (
        <form onSubmit={verify} className="mt-8 space-y-5">
          {qr && (
            <>
              <img
                src={qr}
                alt="QR code à scanner dans votre application d’authentification"
                className="mx-auto size-52"
              />
              <p className="text-sm text-muted-foreground">
                Scannez ce code, puis saisissez les six chiffres affichés.
              </p>
            </>
          )}
          <label htmlFor="mfa-code" className="block text-sm">
            Code de vérification
          </label>
          <Input
            id="mfa-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            required
            className="h-12"
          />
          <Button className="h-12 w-full" disabled={busy}>
            Ouvrir mon espace
            <ArrowRight />
          </Button>
        </form>
      )}
      {message && (
        <p role="alert" className="mt-5 text-sm text-destructive">
          {message}
        </p>
      )}
    </section>
  );
}
