import "@testing-library/jest-dom";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { act } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router";
import Contact from "../src/pages/Contact";
import ContactForm from "../src/components/ContactForm";
import { addDoc } from "firebase/firestore";
import { fetchCachedData } from "../src/lib/cache";

vi.mock("../src/lib/firebase", () => ({ db: {}, storage: {}, auth: {} }));

// The form no longer writes to Firestore, but the mock is kept so we can assert
// addDoc is never called.
vi.mock("firebase/firestore", () => ({
  collection: vi.fn(),
  addDoc: vi.fn(),
  serverTimestamp: vi.fn(),
  doc: vi.fn(),
  setDoc: vi.fn(),
  increment: vi.fn(),
}));

vi.mock("../src/lib/cache", () => ({ fetchCachedData: vi.fn(), dataCache: {} }));

// Realistic Turnstile stand-in: it solves ONCE per mount (like the invisible
// widget) and exposes an imperative reset() on the forwarded ref. reset() does
// NOT auto-solve, so the component's token-clearing on expire/reset is
// observable; the test drives a fresh solve through `ts.solve`.
const ts = vi.hoisted(() => ({ solve: null, resetCalls: 0 }));

vi.mock("@marsidev/react-turnstile", () => ({
  Turnstile: ({ onSuccess, ref }) => {
    ts.solve = onSuccess;
    if (ref && (!ref.current || typeof ref.current.reset !== "function")) {
      ref.current = { reset: () => { ts.resetCalls += 1; } };
      setTimeout(() => onSuccess("mock-turnstile-token"), 0);
    }
    return <div data-testid="turnstile-mock" />;
  },
}));

global.fetch = vi.fn();

const EMPTY = { profile: null, projects: null, skills: null, setup: null, interests: null };

// ContactForm renders a <Link> to /privacy, so it must sit inside a Router.
const renderForm = () =>
  render(
    <MemoryRouter>
      <ContactForm />
    </MemoryRouter>
  );

const fillFields = () => {
  fireEvent.change(screen.getByPlaceholderText("What should I call you?"), { target: { value: "Jane" } });
  fireEvent.change(screen.getByPlaceholderText("Where can I reply?"), { target: { value: "jane@example.com" } });
  fireEvent.change(screen.getByPlaceholderText("What's on your mind?"), { target: { value: "Hi there" } });
};

describe("Contact", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchCachedData.mockImplementation((type) => Promise.resolve(EMPTY[type] ?? null));
  });

  it("renders the standalone page with the live contact form", () => {
    render(<MemoryRouter><Contact /></MemoryRouter>);

    expect(screen.getByRole("heading", { name: /let's connect/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("What should I call you?")).toBeInTheDocument();
    expect(screen.queryByText(/under construction/i)).not.toBeInTheDocument();
  });
});

describe("ContactForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ts.resetCalls = 0;
    ts.solve = null;
  });

  it("renders the live form fields (no under-construction panel)", () => {
    renderForm();

    expect(screen.getByPlaceholderText("What should I call you?")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Where can I reply?")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("What's on your mind?")).toBeInTheDocument();
    expect(screen.queryByText(/under construction/i)).not.toBeInTheDocument();
  });

  it("keeps submit disabled until Turnstile succeeds", async () => {
    renderForm();

    const button = screen.getByRole("button", { name: /send message/i });
    expect(button).toBeDisabled();

    await waitFor(() => expect(screen.getByRole("button", { name: /send message/i })).toBeEnabled());
  });

  it("posts to /api/contact on success and never calls addDoc", async () => {
    global.fetch.mockResolvedValueOnce({ ok: true, status: 200, json: () => Promise.resolve({ success: true }) });

    renderForm();
    await waitFor(() => expect(screen.getByRole("button", { name: /send message/i })).toBeEnabled());

    fillFields();
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(global.fetch).toHaveBeenCalledWith("/api/contact", expect.objectContaining({ method: "POST" }));

    const body = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(body).toMatchObject({
      name: "Jane",
      email: "jane@example.com",
      message: "Hi there",
      turnstileToken: "mock-turnstile-token",
    });
    // The hidden honeypot field is still carried in the JSON body.
    expect(body).toHaveProperty("website", "");

    expect(addDoc).not.toHaveBeenCalled();
  });

  it("clears the single-use token and resets the widget after a successful send", async () => {
    global.fetch.mockResolvedValueOnce({ ok: true, status: 200, json: () => Promise.resolve({ success: true }) });

    renderForm();
    await waitFor(() => expect(screen.getByRole("button", { name: /send message/i })).toBeEnabled());

    fillFields();
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    // Success cleared the consumed token and reset the widget -> submit disabled.
    await waitFor(() => expect(screen.getByRole("button", { name: /sent successfully/i })).toBeDisabled());
    expect(ts.resetCalls).toBeGreaterThan(0);

    // The invisible widget re-arms and issues a fresh token -> submit enabled again.
    act(() => ts.solve("mock-turnstile-token-fresh"));
    await waitFor(() => expect(screen.getByRole("button", { name: /sent successfully/i })).toBeEnabled());
  });

  it("shows the error state when the function returns an error", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: () => Promise.resolve({ error: "Failed security check" }),
    });

    renderForm();
    await waitFor(() => expect(screen.getByRole("button", { name: /send message/i })).toBeEnabled());

    fillFields();
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() => expect(screen.getByRole("button", { name: /error sending/i })).toBeInTheDocument());
  });

  it("drops a submission when the honeypot is filled — no fetch", async () => {
    renderForm();
    await waitFor(() => expect(screen.getByRole("button", { name: /send message/i })).toBeEnabled());

    fillFields();
    fireEvent.change(screen.getByTestId("contact-honeypot"), { target: { value: "http://spam.example" } });
    fireEvent.click(screen.getByRole("button", { name: /send message/i }));

    await waitFor(() => expect(screen.getByRole("button", { name: /sent successfully/i })).toBeInTheDocument());
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("links to the privacy notice", () => {
    renderForm();

    expect(screen.getByRole("link", { name: /privacy notice/i })).toHaveAttribute("href", "/privacy");
  });
});
