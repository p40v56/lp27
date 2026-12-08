import { useId } from "react";
import { KeyRound, Mail, Smartphone } from "lucide-react";
import { signInMethods, type SignInMethod } from "@/lib/sign-in";

const icons = { email: Mail, phone: Smartphone, password: KeyRound };

/**
 * The first thing asked at sign-in, for guests and administrators alike: a code
 * by e-mail, a code by phone, or a password. Three choices of which one is
 * always taken.
 */
export function SignInChoice({
  legend,
  labels,
  value,
  onChange,
  disabled,
}: {
  legend: string;
  labels: Record<SignInMethod, string>;
  value: SignInMethod;
  onChange: (method: SignInMethod) => void;
  disabled?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="sign-in-choice" disabled={disabled}>
      <legend>{legend}</legend>
      <div className="sign-in-choice-row">
        {signInMethods.map((method) => {
          const Icon = icons[method];
          return (
            <label key={method}>
              <input
                type="radio"
                name={name}
                checked={value === method}
                onChange={() => onChange(method)}
              />
              <Icon aria-hidden="true" />
              <span>{labels[method]}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
