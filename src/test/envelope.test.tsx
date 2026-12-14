import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EnvelopeReveal } from "@/components/envelope-reveal";
import {
  armEnvelope,
  disarmEnvelope,
  envelopeArmed,
  envelopeDue,
  envelopeDuration,
  envelopeLikely,
  envelopeSeen,
  markEnvelopeOpened,
  readEnvelopeMode,
} from "@/lib/envelope";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  localStorage.clear();
});

describe("The envelope a personal link arrives as", () => {
  it("is armed by the link, for the visit, until it is opened", () => {
    expect(envelopeArmed()).toBe(false);
    armEnvelope();
    expect(envelopeArmed()).toBe(true);
    disarmEnvelope();
    expect(envelopeArmed()).toBe(false);
  });

  it("is due at every opening, the first time on a device, or never, as the administrators chose", () => {
    expect(readEnvelopeMode("always")).toBe("always");
    expect(readEnvelopeMode("off")).toBe("off");
    // Nothing chosen yet, or something unknown: the first time only.
    expect(readEnvelopeMode(undefined)).toBe("first");
    expect(readEnvelopeMode("toujours")).toBe("first");
    expect(envelopeSeen()).toBe(false);
    expect(envelopeDue("first")).toBe(true);
    expect(envelopeDue("always")).toBe(true);
    expect(envelopeDue("off")).toBe(false);
    armEnvelope();
    markEnvelopeOpened();
    // Opened once: this device has seen it, and the link's arming is spent.
    expect(envelopeSeen()).toBe(true);
    expect(envelopeArmed()).toBe(false);
    expect(envelopeDue("first")).toBe(false);
    expect(envelopeDue("always")).toBe(true);
    expect(envelopeDue("off")).toBe(false);
  });

  it("stands while the page loads when a link armed it or the last visit's choice says so", () => {
    expect(envelopeLikely()).toBe(false);
    armEnvelope();
    expect(envelopeLikely()).toBe(true);
    disarmEnvelope();
    // The choice known at the last visit is kept for the next one.
    envelopeDue("first");
    expect(envelopeLikely()).toBe(true);
    markEnvelopeOpened();
    expect(envelopeLikely()).toBe(false);
    envelopeDue("always");
    expect(envelopeLikely()).toBe(true);
    envelopeDue("off");
    expect(envelopeLikely()).toBe(false);
  });

  it("shows the card at once in a browser that keeps nothing", () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("refused");
      },
      setItem: () => {
        throw new Error("refused");
      },
      removeItem: () => {
        throw new Error("refused");
      },
    });
    expect(() => armEnvelope()).not.toThrow();
    expect(envelopeArmed()).toBe(false);
    expect(() => disarmEnvelope()).not.toThrow();
  });

  it("stays sealed, the monogram in its wax, until it is touched", () => {
    vi.useFakeTimers();
    const opened = vi.fn();
    const { container } = render(<EnvelopeReveal locale="fr" onOpened={opened} />);
    const envelope = screen.getByRole("dialog", { name: "Ouvrir l’invitation" });
    expect(envelope).toHaveAttribute("data-opening", "false");
    expect(screen.getByText("Touchez le cachet pour ouvrir")).toBeInTheDocument();
    // The seal carries the site's monogram, not a drawing of its own.
    expect(container.querySelector(".envelope-seal-mark")?.getAttribute("style")).toContain(
      "monogram",
    );
    // The page behind does not scroll meanwhile.
    expect(document.documentElement).toHaveClass("envelope-shown");
    act(() => vi.advanceTimersByTime(envelopeDuration * 3));
    expect(opened).not.toHaveBeenCalled();
  });

  it("opens once on a touch of the seal, and gives way to the page when the flap has lifted", () => {
    vi.useFakeTimers();
    const opened = vi.fn();
    const { unmount } = render(<EnvelopeReveal locale="en" onOpened={opened} />);
    const seal = screen.getByRole("button", { name: "Open the invitation" });
    fireEvent.click(seal);
    fireEvent.click(seal);
    expect(screen.getByRole("dialog")).toHaveAttribute("data-opening", "true");
    act(() => vi.advanceTimersByTime(envelopeDuration - 1));
    expect(opened).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(opened).toHaveBeenCalledOnce();
    unmount();
    expect(document.documentElement).not.toHaveClass("envelope-shown");
  });

  it("opens from the keyboard, with the same animation on a device set to reduce motion", () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce") }));
    const opened = vi.fn();
    render(<EnvelopeReveal locale="ar" onOpened={opened} />);
    const envelope = screen.getByRole("dialog");
    expect(envelope).toHaveAttribute("dir", "rtl");
    expect(envelope).toHaveFocus();
    fireEvent.keyDown(envelope, { key: "a" });
    expect(envelope).toHaveAttribute("data-opening", "false");
    fireEvent.keyDown(envelope, { key: "Enter" });
    // No shortcut: the card is let out only once the whole animation has played.
    act(() => vi.advanceTimersByTime(envelopeDuration - 1));
    expect(opened).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(opened).toHaveBeenCalledOnce();
  });

  it("tells the page's frame where it stands, so that the card is the letter that comes out", () => {
    vi.useFakeTimers();
    const { container, unmount } = render(
      <main className="invitation-shell">
        <div className="invitation-card">Carte</div>
        <EnvelopeReveal locale="fr" onOpened={vi.fn()} />
      </main>,
    );
    const shell = container.querySelector(".invitation-shell");
    // Closed: the card waits inside. Opening: it is let out, in front of the lifted flap.
    expect(shell).toHaveAttribute("data-sealed", "closed");
    fireEvent.click(screen.getByRole("dialog"));
    expect(shell).toHaveAttribute("data-sealed", "opening");
    for (const layer of [".envelope-back", ".envelope-front", ".envelope-lid"])
      expect(container.querySelector(layer)).toHaveAttribute("data-opening", "true");
    unmount();
    expect(shell).not.toHaveAttribute("data-sealed");
  });

  it("is only shown closed while the page loads: nothing to touch yet", () => {
    vi.useFakeTimers();
    const { container } = render(<EnvelopeReveal locale="fr" />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Touchez le cachet pour ouvrir")).toBeNull();
    const envelope = container.querySelector(".envelope") as HTMLElement;
    expect(envelope).toHaveAttribute("data-waiting", "true");
    fireEvent.click(envelope);
    expect(envelope).toHaveAttribute("data-opening", "false");
    expect(document.documentElement).toHaveClass("envelope-shown");
  });

  it("is forgotten without a trace when the page is left before it has opened", () => {
    vi.useFakeTimers();
    const opened = vi.fn();
    const { unmount } = render(<EnvelopeReveal locale="fr" onOpened={opened} />);
    fireEvent.click(screen.getByRole("dialog"));
    unmount();
    act(() => vi.advanceTimersByTime(envelopeDuration * 2));
    expect(opened).not.toHaveBeenCalled();
  });
});
