import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EnvelopeReveal } from "@/components/envelope-reveal";
import { armEnvelope, disarmEnvelope, envelopeArmed, envelopeDuration } from "@/lib/envelope";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("The envelope a personal link arrives as", () => {
  it("is armed by the link, for the visit, until it is opened", () => {
    expect(envelopeArmed()).toBe(false);
    armEnvelope();
    expect(envelopeArmed()).toBe(true);
    disarmEnvelope();
    expect(envelopeArmed()).toBe(false);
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

  it("opens from the keyboard, and at once for a reader who asked for less motion", () => {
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
    act(() => vi.advanceTimersByTime(350));
    expect(opened).toHaveBeenCalledOnce();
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
