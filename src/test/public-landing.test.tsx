import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PublicPostcard } from "@/components/public-postcard";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/lib/wedding.functions", () => ({
  requestGuestCode: vi.fn(),
  verifyGuestPhoneCode: vi.fn(),
  verifyGuestEmailCode: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {} } }));

afterEach(cleanup);

function landing() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <PublicPostcard />
    </QueryClientProvider>,
  );
}

describe("Public landing page", () => {
  it("shows the monogram and the guest-space entry, and no way into the administration", () => {
    landing();
    expect(screen.getByRole("img", { name: "L & P" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Espace invités" })).toBeInTheDocument();
    expect(screen.queryByText("Administration")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("names the guest space in each language and turns the page for Arabic script", () => {
    const { container } = landing();
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("button", { name: "Guest Space" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "عربي" }));
    expect(screen.getByRole("button", { name: "مساحة المعازيم" })).toBeInTheDocument();
    expect(container.querySelector("main")).toHaveAttribute("dir", "rtl");
    // Lebanese in Latin letters is no longer offered.
    expect(screen.queryByRole("button", { name: "3arabi" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Français" }));
    expect(container.querySelector("main")).toHaveAttribute("dir", "ltr");
  });
});
