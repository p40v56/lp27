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
  it("creates a guest, access recipient and companions in one request", async () => {
    const result = {
      groupId: "10000000-0000-4000-8000-000000000001",
      recipientId: "20000000-0000-4000-8000-000000000001",
    };
    calls.create.mockResolvedValue(result);
    const onCreated = vi.fn().mockResolvedValue(undefined);
    render(<AddInvitation data={data} onCreated={onCreated} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un invité" }));
    fireEvent.change(screen.getByLabelText("Nom de l’invité"), {
      target: { value: "Camille Test" },
    });
    fireEvent.change(screen.getByLabelText("E-mail de réception et de connexion"), {
      target: { value: "camille@example.com" },
    });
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
      },
    });
  });
  it("copies the newly issued personal link without sending an email", async () => {
    const token = "a".repeat(64);
    calls.issue.mockResolvedValue({ token });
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
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/lien/${token}`),
    );
    expect(calls.issue).toHaveBeenCalledExactlyOnceWith({ data: { id: "recipient" } });
  });
});
