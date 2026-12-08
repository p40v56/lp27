import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GuestAccess } from "@/components/guest-access";
import { SettingsManager } from "@/components/admin-settings";
import type { ManagementData } from "@/lib/wedding.functions";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
const calls = vi.hoisted(() => ({ request: vi.fn(), verify: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/lib/wedding.functions", () => ({ requestGuestCode: calls.request }));
vi.mock("@/lib/spotify.functions", () => ({ checkSpotify: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { verifyOtp: calls.verify } },
}));

beforeEach(() => {
  calls.request.mockReset();
  calls.verify.mockReset();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const page = (children: React.ReactNode) =>
  render(<QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>);

/** Opens the guest space dialog, types an address and asks for a code. */
async function ask(
  address = "camille@example.com",
  words = ["Espace invités", "Votre adresse e-mail", "Recevoir mon code"],
) {
  const [entry = "", field = "", button = ""] = words;
  fireEvent.click(screen.getByRole("button", { name: entry }));
  fireEvent.change(await screen.findByLabelText(field), { target: { value: address } });
  fireEvent.click(screen.getByRole("button", { name: new RegExp(button) }));
}

describe("Asking for a sign-in code", () => {
  it("says the code left and asks for it", async () => {
    calls.request.mockResolvedValue({ status: "sent" });
    page(<GuestAccess locale="fr" />);
    await ask(" Camille@Example.com ");
    expect(
      await screen.findByText("Un code vient de vous être envoyé par e-mail."),
    ).toBeInTheDocument();
    expect(calls.request).toHaveBeenCalledExactlyOnceWith({
      data: { email: "camille@example.com" },
    });
    expect(screen.getByLabelText("Code reçu par e-mail")).toBeInTheDocument();
  });

  it("says an address is not invited, and asks for no code", async () => {
    calls.request.mockResolvedValue({ status: "unknown" });
    page(<GuestAccess locale="fr" />);
    await ask();
    expect(await screen.findByText(/Cette adresse n’est pas reconnue/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Code reçu par e-mail")).toBeNull();
  });

  it("says, in the guest's language, that sending does not work, with a short reference and no technical text", async () => {
    calls.request.mockResolvedValue({ status: "unavailable", ref: "e-mail 1016" });
    page(<GuestAccess locale="en" />);
    await ask("camille@example.com", ["Guest Space", "Your email address", "Send me a code"]);
    expect(
      await screen.findByText(
        "Codes cannot be sent right now. Please try again in a few minutes. (e-mail 1016)",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Email code")).toBeNull();
  });

  it("never shows the raw text of a fault behind the site", async () => {
    calls.request.mockRejectedValue(new Error("error code: 1016"));
    page(<GuestAccess locale="fr" />);
    await ask();
    expect(
      await screen.findByText(
        "L’envoi du code ne fonctionne pas pour le moment. Réessayez dans quelques minutes.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/1016/)).toBeNull();
  });

  it("still says when a code is wrong", async () => {
    calls.request.mockResolvedValue({ status: "sent" });
    calls.verify.mockResolvedValue({ error: { message: "Token has expired or is invalid" } });
    page(<GuestAccess locale="fr" />);
    await ask();
    fireEvent.change(await screen.findByLabelText("Code reçu par e-mail"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Ouvrir mon invitation/ }));
    expect(await screen.findByText("Ce code est incorrect ou expiré.")).toBeInTheDocument();
  });
});

describe("Second sign-in step in the settings", () => {
  const management = (settings: Record<string, unknown>) =>
    ({ settings }) as unknown as ManagementData;
  const box = () =>
    screen.getByRole("checkbox", { name: /Demander une seconde vérification à la connexion/ });

  it("is on by default and is only switched off after a clear warning", async () => {
    const act = vi.fn().mockResolvedValue(true);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    page(<SettingsManager data={management({})} act={act} busy={false} />);
    expect(box()).toBeChecked();
    fireEvent.click(box());
    expect(confirm).toHaveBeenCalledWith(
      expect.stringContaining("Le code reçu par e-mail suffira"),
    );
    expect(act).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(box());
    await vi.waitFor(() =>
      expect(act).toHaveBeenCalledExactlyOnceWith({
        kind: "settings",
        values: { adminTwoStep: false },
      }),
    );
  });

  it("is switched back on without a question", async () => {
    const act = vi.fn().mockResolvedValue(true);
    const confirm = vi.spyOn(window, "confirm");
    page(<SettingsManager data={management({ admin_two_step: false })} act={act} busy={false} />);
    expect(box()).not.toBeChecked();
    fireEvent.click(box());
    await vi.waitFor(() =>
      expect(act).toHaveBeenCalledExactlyOnceWith({
        kind: "settings",
        values: { adminTwoStep: true },
      }),
    );
    expect(confirm).not.toHaveBeenCalled();
  });
});
