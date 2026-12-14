import { useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { SignInChoice } from "@/components/sign-in-choice";
import {
  requestGuestCode,
  verifyGuestEmailCode,
  verifyGuestPhoneCode,
} from "@/lib/wedding.functions";
import type { SignInMethod } from "@/lib/sign-in";
import { weddingCopy, localeDirection, type WeddingLocale } from "@/lib/wedding-copy";
import { supabase } from "@/integrations/supabase/client";

/**
 * The way back in for a returning recipient, who chooses how: a one-time code
 * sent to their sign-in e-mail, a one-time code sent on WhatsApp to a number
 * their group gave, or the optional password they created after replying.
 */
export function GuestAccess({ locale }: { locale: WeddingLocale }) {
  const copy = weddingCopy[locale];
  const send = useServerFn(requestGuestCode);
  const verifyPhone = useServerFn(verifyGuestPhoneCode);
  const verifyEmail = useServerFn(verifyGuestEmailCode);
  const cache = useQueryClient();
  const navigate = useNavigate();
  const [method, setMethod] = useState<SignInMethod>("email");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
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

  async function request() {
    const address = email.trim().toLowerCase();
    const result = await send({
      data: byPhone ? { phone: phone.trim() } : { email: address },
    });
    if (result.status === "setup_required") {
      setMessage(byPhone ? copy.phonePending : copy.pending);
      return;
    }
    if (result.status === "invalid") {
      setMessage(copy.phoneInvalid);
      return;
    }
    if (result.status === "unknown") {
      setMessage(copy.unknown);
      return;
    }
    if (result.status === "wait") {
      setMessage(copy.tooMany);
      return;
    }
    if (result.status === "unavailable") {
      // The short reference tells whoever looks into it which part did not answer.
      setMessage(`${copy.unavailable} (${result.ref})`);
      return;
    }
    if (!byPhone) setEmail(address);
    setSent(true);
    setCode("");
    setMessage(byPhone ? copy.phoneSent : copy.sent);
  }

  async function resend() {
    setBusy(true);
    setMessage("");
    try {
      await request();
    } catch {
      setMessage(copy.unavailable);
    } finally {
      setBusy(false);
    }
  }

  // After signing in, a guest who scanned the venue code (…/reponse#seating)
  // lands on the section they came for.
  async function enter() {
    localStorage.removeItem("wedding-seating");
    cache.removeQueries({ queryKey: ["guest-invitation"] });
    await cache.invalidateQueries();
    const hash = window.location.hash.slice(1);
    if (hash) await navigate({ to: "/reponse", hash });
    else await navigate({ to: "/invitation" });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (method === "password") {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (error) throw new Error(copy.wrongPassword);
        await enter();
      } else if (!sent) {
        await request();
      } else if (byPhone) {
        // The code is checked behind the site, which alone knows whose number this is.
        let session: Awaited<ReturnType<typeof verifyPhone>>;
        try {
          session = await verifyPhone({ data: { phone: phone.trim(), code: code.trim() } });
        } catch {
          throw new Error(copy.invalid);
        }
        const { error } = await supabase.auth.setSession(session);
        if (error) throw new Error(copy.invalid);
        await enter();
      } else {
        // Checked behind the site too: the address may be a guest's own, which opens the space
        // of their group through the access of its head of family.
        let session: Awaited<ReturnType<typeof verifyEmail>>;
        try {
          session = await verifyEmail({
            data: { email: email.trim().toLowerCase(), code: code.trim() },
          });
        } catch {
          throw new Error(copy.invalid);
        }
        const { error } = await supabase.auth.setSession(session);
        if (error) throw new Error(copy.invalid);
        await enter();
      }
    } catch (e) {
      // Only the two messages written for the guest are shown as they are; anything else is a
      // fault behind the site, told in the guest's language and without its technical text.
      const known = e instanceof Error && [copy.wrongPassword, copy.invalid].includes(e.message);
      setMessage(known ? e.message : copy.unavailable);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog onOpenChange={reset}>
      <DialogTrigger asChild>
        <Button variant="ghost" className="invitation-entry">
          {copy.signIn}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md p-8" dir={localeDirection(locale)}>
        <DialogTitle className="font-display text-3xl">{copy.title}</DialogTitle>
        <DialogDescription>
          {method === "phone"
            ? copy.phoneDescription
            : method === "password"
              ? copy.passwordDescription
              : copy.description}
        </DialogDescription>
        <form onSubmit={submit} className="mt-3 space-y-5">
          <SignInChoice
            legend={copy.methods}
            labels={{ email: copy.byEmail, phone: copy.byPhone, password: copy.byPassword }}
            value={method}
            disabled={busy}
            onChange={(next) => {
              reset();
              setMethod(next);
            }}
          />
          {byPhone ? (
            <label className="grid gap-2 text-sm">
              {copy.phone}
              <Input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                disabled={sent}
                required
                autoComplete="tel"
                placeholder="+33 6 12 34 56 78"
                dir="ltr"
              />
            </label>
          ) : (
            <label className="grid gap-2 text-sm">
              {copy.email}
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={sent}
                required
                autoComplete="email"
                dir="ltr"
              />
            </label>
          )}
          {method === "password" && (
            <label className="grid gap-2 text-sm">
              {copy.password}
              <Input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                dir="ltr"
              />
            </label>
          )}
          {sent && method !== "password" && (
            <label className="grid gap-2 text-sm">
              {byPhone ? copy.phoneCode : copy.code}
              <Input
                inputMode="numeric"
                pattern="[0-9]{6,8}"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                dir="ltr"
              />
            </label>
          )}
          <Button disabled={busy} className="h-12 w-full">
            {method === "password" || sent ? copy.open : copy.send} →
          </Button>
          {sent && method !== "password" && (
            <div className="flex flex-wrap justify-between gap-2">
              <Button type="button" variant="link" disabled={busy} onClick={resend}>
                {copy.resend}
              </Button>
              <Button type="button" variant="link" disabled={busy} onClick={reset}>
                {byPhone ? copy.changePhone : copy.changeEmail}
              </Button>
            </div>
          )}
          {message && (
            <p role="status" className="text-sm text-muted-foreground">
              {message}
            </p>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
