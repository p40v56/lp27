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
import { requestGuestCode } from "@/lib/wedding.functions";
import { weddingCopy, localeDirection, type WeddingLocale } from "@/lib/wedding-copy";
import { supabase } from "@/integrations/supabase/client";

/**
 * The discreet way back in for a returning recipient: a one-time code sent to
 * their sign-in email, or the optional password they created after replying.
 */
export function GuestAccess({ locale }: { locale: WeddingLocale }) {
  const copy = weddingCopy[locale];
  const send = useServerFn(requestGuestCode);
  const cache = useQueryClient();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [withPassword, setWithPassword] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  function reset() {
    setSent(false);
    setCode("");
    setPassword("");
    setMessage("");
  }

  async function request() {
    const address = email.trim().toLowerCase();
    const result = await send({ data: { email: address } });
    if (result.status === "setup_required") {
      setMessage(copy.pending);
      return;
    }
    if (result.status === "unknown") {
      setMessage(copy.unknown);
      return;
    }
    if (result.status === "unavailable") {
      // The short reference tells whoever looks into it which part did not answer.
      setMessage(`${copy.unavailable} (${result.ref})`);
      return;
    }
    setEmail(address);
    setSent(true);
    setCode("");
    setMessage(copy.sent);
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
      if (withPassword) {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (error) throw new Error(copy.wrongPassword);
        await enter();
      } else if (!sent) {
        await request();
      } else {
        const { error } = await supabase.auth.verifyOtp({
          email,
          token: code.trim(),
          type: "magiclink",
        });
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
        <DialogDescription>{copy.description}</DialogDescription>
        <form onSubmit={submit} className="mt-3 space-y-5">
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
          {withPassword && (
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
          {sent && !withPassword && (
            <label className="grid gap-2 text-sm">
              {copy.code}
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
            {withPassword || sent ? copy.open : copy.send} →
          </Button>
          <div className="flex flex-wrap justify-between gap-2">
            {sent && !withPassword && (
              <>
                <Button type="button" variant="link" disabled={busy} onClick={resend}>
                  {copy.resend}
                </Button>
                <Button type="button" variant="link" disabled={busy} onClick={reset}>
                  {copy.changeEmail}
                </Button>
              </>
            )}
            <Button
              type="button"
              variant="link"
              disabled={busy}
              onClick={() => {
                reset();
                setWithPassword((value) => !value);
              }}
            >
              {withPassword ? copy.useCode : copy.usePassword}
            </Button>
          </div>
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
