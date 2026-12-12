import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AddInvitation, InvitationLink } from "@/components/admin-invitation-create";
import type { ManagementData } from "@/lib/wedding.functions";

const calls = vi.hoisted(() => ({ create: vi.fn(), issue: vi.fn() }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/wedding.functions", () => ({
  createGuestInvitation: calls.create,
  issueInvitation: calls.issue,
}));
const data: ManagementData = {
  postcardUrl: "",
  groups: [],
  guests: [],
  recipients: [],
  events: [
    {
      id: "30000000-0000-4000-8000-000000000001",
      name: { fr: "Mariage" },
      venue: {},
      starts_at: null,
      time_zone: null,
      published: false,
    },
  ],
  eligibility: [],
  responses: [],
  songs: [],
  contacts: [],
  slots: [],
  sections: [],
  tables: [],
  seats: [],
  photos: [],
  sends: [],
  deliveries: [],
  settings: {},
  sendingStatus: {
    mail: false,
    spotify: false,
    mailTracking: false,
    whatsapp: false,
    whatsappTracking: false,
    job: false,
  },
  programmeImages: {},
  groupMessages: [],
  audit: [],
};
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
describe("Administrator invitation actions", () => {
  it("creates a family, its head and the other guests in one request", async () => {
    const result = {
      groupId: "10000000-0000-4000-8000-000000000001",
      recipientId: "20000000-0000-4000-8000-000000000001",
    };
    calls.create.mockResolvedValue(result);
    const onCreated = vi.fn().mockResolvedValue(undefined);
    render(<AddInvitation data={data} onCreated={onCreated} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter une famille" }));
    fireEvent.change(screen.getByLabelText("Chef de famille (prénom et nom)"), {
      target: { value: "Camille Test" },
    });
    fireEvent.change(screen.getByLabelText("E-mail du chef de famille"), {
      target: { value: "camille@example.com" },
    });
    // The head of family has a number too, written with their agreement.
    expect(screen.getByLabelText("Numéro WhatsApp du chef de famille")).toBeRequired();
    fireEvent.change(screen.getByLabelText("Numéro WhatsApp du chef de famille"), {
      target: { value: " +33 6 12 34 56 78 " },
    });
    const add = screen.getByRole("button", { name: "Ajouter et préparer le lien" });
    expect(add).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /a accepté de recevoir les messages/ }));
    expect(add).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Autres personnes invitées dans ce groupe"), {
      target: { value: "Alex Test\nLou Test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ajouter et préparer le lien" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(result));
    expect(calls.create).toHaveBeenCalledExactlyOnceWith({
      data: {
        groupId: null,
        groupName: "Camille Test",
        name: "Camille Test",
        email: "camille@example.com",
        locale: "fr",
        companions: ["Alex Test", "Lou Test"],
        events: ["30000000-0000-4000-8000-000000000001"],
        slots: 0,
        whatsapp: "+33 6 12 34 56 78",
        consent: true,
      },
    });
  });
  it("copies the newly issued personal link without sending an email", async () => {
    const token = "a".repeat(64);
    // The link is handed out as the site writes it: here in its short form.
    const path = "invite/famille-test/k7wm";
    calls.issue.mockResolvedValue({ token, path });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const onIssued = vi.fn().mockResolvedValue(undefined);
    render(
      <InvitationLink
        recipient={{
          id: "recipient",
          group_id: "group",
          name: "Camille",
          sign_in_email: "camille@example.com",
          preferred_language: "fr",
          recipient_slot: 1,
          revoked_at: null,
          user_id: null,
        }}
        onClose={() => {}}
        onIssued={onIssued}
      />,
    );
    expect(calls.issue).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Créer le lien personnel" }));
    await waitFor(() => expect(onIssued).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole("button", { name: "Copier le lien" }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/${path}`),
    );
    expect(calls.issue).toHaveBeenCalledExactlyOnceWith({ data: { id: "recipient" } });
  });
});
