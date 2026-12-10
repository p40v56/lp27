import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentType } from "react";

const calls = vi.hoisted(() => ({ identity: vi.fn(), user: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getUser: calls.user, signOut: vi.fn() } },
}));
vi.mock("@/lib/admin.functions", () => ({ adminIdentity: calls.identity }));
vi.mock("@/components/admin-access", () => ({
  AdminAccess: () => <p>Connexion</p>,
  AdminSecondStep: () => <p>Code de l’application</p>,
}));
vi.mock("@/components/admin-dashboard", () => ({
  AdminDashboard: () => <p>Carnet</p>,
  AdminTop: () => <header />,
}));

import { Route } from "@/routes/admin";

const Portal = (Route as unknown as { options: { component: ComponentType } }).options.component;
const open = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Portal />
    </QueryClientProvider>,
  );

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("The administrators' door", () => {
  it("opens the notebook for an administrator the database lets in", async () => {
    calls.user.mockResolvedValue({ data: { user: { id: "u1" } } });
    calls.identity.mockResolvedValue({
      slot: 1,
      needsMfa: false,
      stepSwitchedOff: false,
      email: "",
    });
    open();
    expect(await screen.findByText("Carnet")).toBeInTheDocument();
    expect(screen.queryByText("Code de l’application")).toBeNull();
  });

  it("asks for the second step when the database asks for it, without comment when the setting agrees", async () => {
    calls.user.mockResolvedValue({ data: { user: { id: "u1" } } });
    calls.identity.mockResolvedValue({
      slot: 1,
      needsMfa: true,
      stepSwitchedOff: false,
      email: "",
    });
    open();
    expect(await screen.findByText("Code de l’application")).toBeInTheDocument();
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("says why the second step is still asked once it was switched off in the settings", async () => {
    calls.user.mockResolvedValue({ data: { user: { id: "u1" } } });
    calls.identity.mockResolvedValue({ slot: 1, needsMfa: true, stepSwitchedOff: true, email: "" });
    open();
    const note = await screen.findByRole("note", {
      name: "Seconde vérification désactivée dans les réglages",
    });
    expect(note).toHaveTextContent("la base de données la demande encore");
    expect(note).toHaveTextContent("lp27-supabase-4-seconde-verification.sql");
    // The step itself stays: the site does not open the door in the database's place.
    expect(screen.getByText("Code de l’application")).toBeInTheDocument();
    expect(screen.queryByText("Carnet")).toBeNull();
  });

  it("shows the sign-in to someone who is not signed in", async () => {
    calls.user.mockResolvedValue({ data: { user: null } });
    open();
    expect(await screen.findByText("Connexion")).toBeInTheDocument();
    expect(calls.identity).not.toHaveBeenCalled();
  });
});
