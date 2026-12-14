import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GuestAccess } from "@/components/guest-access";
import { SettingsManager } from "@/components/admin-settings";
import { AdminAccess } from "@/components/admin-access";
import { weddingCopy } from "@/lib/wedding-copy";
import type { ManagementData } from "@/lib/wedding.functions";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
const calls = vi.hoisted(() => ({
  testCode: vi.fn(),
  request: vi.fn(),
  verify: vi.fn(),
  verifyPhone: vi.fn(),
  verifyEmail: vi.fn(),
  setSession: vi.fn(),
  signIn: vi.fn(),
  updateUser: vi.fn(),
  getUser: vi.fn(),
  savePhone: vi.fn(),
  adminRequest: vi.fn(),
  adminVerifyPhone: vi.fn(),
  navigate: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => calls.navigate }));
vi.mock("@/lib/wedding.functions", () => ({
  schedulerStatus: async () => ({ key: false, seenAt: null }),
  requestGuestCode: calls.request,
  verifyGuestPhoneCode: calls.verifyPhone,
  verifyGuestEmailCode: calls.verifyEmail,
  sendTestCode: calls.testCode,
  saveSiteDescription: vi.fn(),
  savePublicPicture: vi.fn(),
}));
vi.mock("@/lib/admin.functions", () => ({
  saveAdminPhone: calls.savePhone,
  requestAdminCode: calls.adminRequest,
  verifyAdminPhoneCode: calls.adminVerifyPhone,
}));
vi.mock("@/lib/spotify.functions", () => ({ checkSpotify: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      verifyOtp: calls.verify,
      setSession: calls.setSession,
      signInWithPassword: calls.signIn,
      updateUser: calls.updateUser,
      getUser: calls.getUser,
    },
  },
}));

beforeEach(() => {
  Object.values(calls).forEach((call) => call.mockReset());
  calls.getUser.mockResolvedValue({ data: { user: null } });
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

  it("checks the e-mail code behind the site, which knows whose space the address opens", async () => {
    calls.request.mockResolvedValue({ status: "sent" });
    calls.verifyEmail.mockResolvedValue({ access_token: "a", refresh_token: "r" });
    calls.setSession.mockResolvedValue({ error: null });
    page(<GuestAccess locale="fr" />);
    await ask();
    fireEvent.change(await screen.findByLabelText("Code reçu par e-mail"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Ouvrir mon invitation/ }));
    await vi.waitFor(() =>
      expect(calls.setSession).toHaveBeenCalledExactlyOnceWith({
        access_token: "a",
        refresh_token: "r",
      }),
    );
    expect(calls.verifyEmail).toHaveBeenCalledExactlyOnceWith({
      data: { email: "camille@example.com", code: "123456" },
    });
    // The browser itself never checks a guest's code: the address may be a guest's own.
    expect(calls.verify).not.toHaveBeenCalled();
  });

  it("asks to wait when too many codes were asked for", async () => {
    calls.request.mockResolvedValue({ status: "wait" });
    page(<GuestAccess locale="fr" />);
    await ask();
    expect(
      await screen.findByText("Trop de demandes pour le moment. Réessayez dans une heure."),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Code reçu par e-mail")).toBeNull();
  });

  it("still says when a code is wrong", async () => {
    calls.request.mockResolvedValue({ status: "sent" });
    calls.verifyEmail.mockRejectedValue(new Error("Code incorrect ou expiré."));
    page(<GuestAccess locale="fr" />);
    await ask();
    fireEvent.change(await screen.findByLabelText("Code reçu par e-mail"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Ouvrir mon invitation/ }));
    expect(await screen.findByText("Ce code est incorrect ou expiré.")).toBeInTheDocument();
  });
});

describe("Choosing how to sign in to the guest space", () => {
  const choice = (name: string) => screen.getByRole("radio", { name });
  const open = () => fireEvent.click(screen.getByRole("button", { name: "Espace invités" }));

  it("offers a code by e-mail, a code by phone or a password, the e-mail code first", async () => {
    page(<GuestAccess locale="fr" />);
    open();
    expect(
      await screen.findByRole("group", { name: "Comment souhaitez-vous vous connecter ?" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((radio) => radio.parentElement?.textContent)).toEqual([
      "Code par e-mail",
      "Code par téléphone",
      "Mot de passe",
    ]);
    expect(choice("Code par e-mail")).toBeChecked();
    // Each choice asks only for what it needs.
    expect(screen.getByLabelText("Votre adresse e-mail")).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Mot de passe", { selector: "input[type=password]" }),
    ).toBeNull();
    fireEvent.click(choice("Code par téléphone"));
    expect(screen.getByLabelText("Votre numéro de téléphone")).toBeInTheDocument();
    expect(screen.queryByLabelText("Votre adresse e-mail")).toBeNull();
    fireEvent.click(choice("Mot de passe"));
    expect(screen.getByLabelText("Votre adresse e-mail")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Mot de passe", { selector: "input[type=password]" }),
    ).toBeInTheDocument();
  });

  it("names the three choices in every language of the site", () => {
    for (const locale of ["fr", "en", "ar"] as const) {
      const words = weddingCopy[locale];
      for (const key of [
        "methods",
        "byEmail",
        "byPhone",
        "byPassword",
        "phone",
        "phoneDescription",
        "passwordDescription",
        "phoneSent",
        "phonePending",
        "phoneInvalid",
        "phoneCode",
        "changePhone",
      ] as const)
        expect(words[key], `${locale} ${key}`).toBeTruthy();
      expect(new Set([words.byEmail, words.byPhone, words.byPassword]).size).toBe(3);
    }
  });

  it("sends the code to the phone, checks it behind the site and opens the space", async () => {
    calls.request.mockResolvedValue({ status: "sent" });
    calls.verifyPhone.mockResolvedValue({ access_token: "a", refresh_token: "r" });
    calls.setSession.mockResolvedValue({ error: null });
    page(<GuestAccess locale="fr" />);
    open();
    fireEvent.click(await screen.findByRole("radio", { name: "Code par téléphone" }));
    fireEvent.change(screen.getByLabelText("Votre numéro de téléphone"), {
      target: { value: " +33 6 12 34 56 78 " },
    });
    fireEvent.click(screen.getByRole("button", { name: /Recevoir mon code/ }));
    // The same sentence whether the number is known or not.
    expect(
      await screen.findByText(
        "Si ce numéro figure dans votre invitation, un code vient d’y être envoyé sur WhatsApp.",
      ),
    ).toBeInTheDocument();
    expect(calls.request).toHaveBeenCalledExactlyOnceWith({
      data: { phone: "+33 6 12 34 56 78" },
    });
    fireEvent.change(screen.getByLabelText("Code reçu sur WhatsApp"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Ouvrir mon invitation/ }));
    await vi.waitFor(() => expect(calls.navigate).toHaveBeenCalledWith({ to: "/invitation" }));
    expect(calls.verifyPhone).toHaveBeenCalledExactlyOnceWith({
      data: { phone: "+33 6 12 34 56 78", code: "123456" },
    });
    expect(calls.setSession).toHaveBeenCalledExactlyOnceWith({
      access_token: "a",
      refresh_token: "r",
    });
    // The address behind the number is never asked of the browser, nor checked by it.
    expect(calls.verify).not.toHaveBeenCalled();
  });

  it("says when the phone code is not open yet, when a number is wrong, and when a code is", async () => {
    page(<GuestAccess locale="fr" />);
    open();
    fireEvent.click(await screen.findByRole("radio", { name: "Code par téléphone" }));
    const number = screen.getByLabelText("Votre numéro de téléphone");
    const ask = () => fireEvent.click(screen.getByRole("button", { name: /Recevoir mon code/ }));
    fireEvent.change(number, { target: { value: "0612" } });
    calls.request.mockResolvedValueOnce({ status: "setup_required" });
    ask();
    expect(
      await screen.findByText(/Le code par téléphone n’est pas encore disponible/),
    ).toBeInTheDocument();
    calls.request.mockResolvedValueOnce({ status: "invalid" });
    ask();
    expect(await screen.findByText(/Ce numéro n’est pas valide/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Code reçu sur WhatsApp")).toBeNull();
    calls.request.mockResolvedValueOnce({ status: "sent" });
    ask();
    fireEvent.change(await screen.findByLabelText("Code reçu sur WhatsApp"), {
      target: { value: "000000" },
    });
    calls.verifyPhone.mockRejectedValue(new Error("Code incorrect ou expiré."));
    fireEvent.click(screen.getByRole("button", { name: /Ouvrir mon invitation/ }));
    expect(await screen.findByText("Ce code est incorrect ou expiré.")).toBeInTheDocument();
    expect(calls.setSession).not.toHaveBeenCalled();
    expect(calls.navigate).not.toHaveBeenCalled();
  });

  it("opens the space with the address and the password", async () => {
    calls.signIn.mockResolvedValueOnce({ error: new Error("Invalid login credentials") });
    page(<GuestAccess locale="fr" />);
    open();
    fireEvent.click(await screen.findByRole("radio", { name: "Mot de passe" }));
    fireEvent.change(screen.getByLabelText("Votre adresse e-mail"), {
      target: { value: " Camille@Example.com " },
    });
    fireEvent.change(screen.getByLabelText("Mot de passe", { selector: "input[type=password]" }), {
      target: { value: "secret-secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Ouvrir mon invitation/ }));
    expect(await screen.findByText("Adresse ou mot de passe incorrect.")).toBeInTheDocument();
    calls.signIn.mockResolvedValueOnce({ error: null });
    fireEvent.click(screen.getByRole("button", { name: /Ouvrir mon invitation/ }));
    await vi.waitFor(() => expect(calls.navigate).toHaveBeenCalledWith({ to: "/invitation" }));
    expect(calls.signIn).toHaveBeenLastCalledWith({
      email: "camille@example.com",
      password: "secret-secret",
    });
    expect(calls.request).not.toHaveBeenCalled();
  });
});

describe("Choosing how to sign in to the administration", () => {
  const choice = (name: string) => screen.getByRole("radio", { name });

  it("asks for a code by e-mail unless another way is chosen", async () => {
    calls.adminRequest.mockResolvedValue({ status: "sent" });
    calls.verify.mockResolvedValue({ error: null });
    page(<AdminAccess />);
    expect(choice("Code par e-mail")).toBeChecked();
    fireEvent.change(screen.getByLabelText("Adresse e-mail"), {
      target: { value: "admin@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Recevoir mon code" }));
    fireEvent.change(await screen.findByLabelText("Code reçu par e-mail"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Vérifier mon code" }));
    await vi.waitFor(() =>
      expect(calls.verify).toHaveBeenCalledExactlyOnceWith({
        email: "admin@example.com",
        token: "123456",
        type: "magiclink",
      }),
    );
    expect(calls.adminRequest).toHaveBeenCalledExactlyOnceWith({
      data: { email: "admin@example.com" },
    });
  });

  it("sends the code to the administrator's phone and checks it behind the site", async () => {
    calls.adminRequest.mockResolvedValue({ status: "sent" });
    calls.adminVerifyPhone.mockResolvedValue({ access_token: "a", refresh_token: "r" });
    calls.setSession.mockResolvedValue({ error: null });
    page(<AdminAccess />);
    fireEvent.click(choice("Code par téléphone"));
    fireEvent.change(screen.getByLabelText("Numéro de téléphone"), {
      target: { value: "+33612345678" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Recevoir mon code" }));
    expect(
      await screen.findByText(/Si ce numéro est celui d’un administrateur/),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Code reçu sur WhatsApp"), {
      target: { value: "654321" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Vérifier mon code" }));
    await vi.waitFor(() =>
      expect(calls.setSession).toHaveBeenCalledExactlyOnceWith({
        access_token: "a",
        refresh_token: "r",
      }),
    );
    expect(calls.adminRequest).toHaveBeenCalledExactlyOnceWith({ data: { phone: "+33612345678" } });
    expect(calls.adminVerifyPhone).toHaveBeenCalledExactlyOnceWith({
      data: { phone: "+33612345678", code: "654321" },
    });
    // A wrong code says so and installs nothing.
    calls.setSession.mockClear();
    calls.adminVerifyPhone.mockRejectedValue(new Error("refus"));
    fireEvent.click(screen.getByRole("button", { name: "Vérifier mon code" }));
    expect(await screen.findByText("Ce code est incorrect ou expiré.")).toBeInTheDocument();
    expect(calls.setSession).not.toHaveBeenCalled();
  });

  it("says when the phone code is not switched on, and signs in with a password", async () => {
    calls.adminRequest.mockResolvedValue({ status: "setup_required" });
    page(<AdminAccess />);
    fireEvent.click(choice("Code par téléphone"));
    fireEvent.change(screen.getByLabelText("Numéro de téléphone"), { target: { value: "+336" } });
    fireEvent.click(screen.getByRole("button", { name: "Recevoir mon code" }));
    expect(await screen.findByText(/Le code par téléphone n’est pas activé/)).toBeInTheDocument();
    fireEvent.click(choice("Mot de passe"));
    calls.signIn.mockResolvedValueOnce({ error: new Error("Invalid login credentials") });
    fireEvent.change(screen.getByLabelText("Adresse e-mail"), {
      target: { value: " Admin@Example.com " },
    });
    fireEvent.change(screen.getByLabelText("Mot de passe", { selector: "input[type=password]" }), {
      target: { value: "un-long-secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir mon espace" }));
    expect(await screen.findByText("Adresse ou mot de passe incorrect.")).toBeInTheDocument();
    expect(calls.signIn).toHaveBeenLastCalledWith({
      email: "admin@example.com",
      password: "un-long-secret",
    });
  });
});

describe("Sign-in in the settings", () => {
  const management = (settings: Record<string, unknown>) =>
    ({ settings }) as unknown as ManagementData;
  const me = "11111111-1111-4111-8111-111111111111";

  it("proves the code template with a test code before the phone code can be switched on", async () => {
    calls.getUser.mockResolvedValue({ data: { user: { id: me } } });
    calls.testCode.mockResolvedValue({ to: "+33600000000" });
    const wired = (settings: Record<string, unknown>) =>
      ({
        settings: { admin_phones: { [me]: "+33600000000" }, ...settings },
        sendingStatus: { whatsapp: true },
      }) as unknown as ManagementData;
    const view = page(
      <SettingsManager
        data={wired({ whatsapp_code_template: "lp27_code" })}
        act={vi.fn()}
        busy={false}
      />,
    );
    const box = () =>
      screen.getByRole("checkbox", { name: /Envoyer les codes demandés par téléphone/ });
    const state = () =>
      within(screen.getByRole("list", { name: "Où en est le code par téléphone" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent);
    // Named, but not proved: the switch stays out of reach, and the list says where things stand.
    expect(box()).toBeDisabled();
    expect(state()).toEqual([
      "Fait : Compte WhatsApp Business relié au projet",
      "À faire : Le numéro du mariage n’a encore rien pu envoyer : faites d’abord passer le test de Messages → Réglages WhatsApp",
      "Fait : Modèle des codes enregistré : lp27_code",
      "À faire : Modèle des codes pas encore prouvé par un code de test",
    ]);
    // The test goes to the administrator's own number unless another is typed.
    const number = screen.getByLabelText("Numéro WhatsApp qui reçoit le code de test");
    await vi.waitFor(() => expect(number).toHaveValue("+33600000000"));
    fireEvent.click(screen.getByRole("button", { name: "M’envoyer un code de test" }));
    expect(
      await screen.findByText(/Code de test accepté par WhatsApp pour le \+33600000000/),
    ).toBeInTheDocument();
    expect(calls.testCode).toHaveBeenCalledExactlyOnceWith({ data: { number: "+33600000000" } });
    // What WhatsApp answers when it refuses is shown as it is.
    calls.testCode.mockRejectedValue(new Error("Refusé par WhatsApp (code 132001) : introuvable"));
    fireEvent.click(screen.getByRole("button", { name: "M’envoyer un code de test" }));
    expect(
      await screen.findByText("Refusé par WhatsApp (code 132001) : introuvable"),
    ).toBeInTheDocument();
    view.unmount();
    // Proved: the switch can be used.
    page(
      <SettingsManager
        data={wired({ whatsapp_code_template: "lp27_code", whatsapp_code_verified: true })}
        act={vi.fn()}
        busy={false}
      />,
    );
    expect(box()).toBeEnabled();
    expect(state()[3]).toBe("Fait : Modèle des codes prouvé par un code de test");
  });

  it("offers no test while WhatsApp is not connected or no template is saved", () => {
    page(<SettingsManager data={management({})} act={vi.fn()} busy={false} />);
    expect(screen.getByRole("button", { name: "M’envoyer un code de test" })).toBeDisabled();
    cleanup();
    page(
      <SettingsManager
        data={management({ whatsapp_code_template: "lp27_code" })}
        act={vi.fn()}
        busy={false}
      />,
    );
    // A template, a number typed, but no connection.
    fireEvent.change(screen.getByLabelText("Numéro WhatsApp qui reçoit le code de test"), {
      target: { value: "+33612345678" },
    });
    expect(screen.getByRole("button", { name: "M’envoyer un code de test" })).toBeDisabled();
  });

  it("switches the phone code on only once its template is named and proved", async () => {
    const act = vi.fn().mockResolvedValue(true);
    const view = page(<SettingsManager data={management({})} act={act} busy={false} />);
    const box = () =>
      screen.getByRole("checkbox", { name: /Envoyer les codes demandés par téléphone/ });
    expect(box()).not.toBeChecked();
    expect(box()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Nom du modèle d’authentification approuvé"), {
      target: { value: " lp27_code " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer le modèle" }));
    await vi.waitFor(() =>
      expect(act).toHaveBeenCalledExactlyOnceWith({
        kind: "settings",
        values: { codeTemplate: "lp27_code" },
      }),
    );
    view.unmount();
    act.mockClear();
    page(
      <SettingsManager
        data={management({ whatsapp_code_template: "lp27_code", whatsapp_code_verified: true })}
        act={act}
        busy={false}
      />,
    );
    expect(box()).toBeEnabled();
    fireEvent.click(box());
    await vi.waitFor(() =>
      expect(act).toHaveBeenCalledExactlyOnceWith({
        kind: "settings",
        values: { phoneCodes: true },
      }),
    );
  });

  it("lets an administrator record their own number and their own password", async () => {
    calls.getUser.mockResolvedValue({ data: { user: { id: me } } });
    calls.savePhone.mockResolvedValue({ phone: "+33612345678" });
    calls.updateUser.mockResolvedValue({ error: null });
    page(
      <SettingsManager
        data={management({ admin_phones: { [me]: "+33600000000", autre: "+33611111111" } })}
        act={vi.fn()}
        busy={false}
      />,
    );
    const number = screen.getByLabelText("Mon numéro WhatsApp, pour recevoir mon code");
    // The number shown is the reader's own, never another administrator's.
    await vi.waitFor(() => expect(number).toHaveValue("+33600000000"));
    fireEvent.change(number, { target: { value: "06 12 34 56 78" } });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer mon numéro" }));
    expect(await screen.findByText("Numéro enregistré : +33612345678.")).toBeInTheDocument();
    expect(calls.savePhone).toHaveBeenCalledExactlyOnceWith({ data: { phone: "06 12 34 56 78" } });
    // A password too short is not sent.
    const password = screen.getByLabelText(/Mon mot de passe/);
    const save = screen.getByRole("button", { name: "Enregistrer mon mot de passe" });
    fireEvent.change(password, { target: { value: "court" } });
    expect(save).toBeDisabled();
    fireEvent.change(password, { target: { value: "un-secret-assez-long" } });
    fireEvent.click(save);
    expect(await screen.findByText(/Mot de passe enregistré/)).toBeInTheDocument();
    expect(calls.updateUser).toHaveBeenCalledExactlyOnceWith({ password: "un-secret-assez-long" });
    expect(password).toHaveValue("");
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
