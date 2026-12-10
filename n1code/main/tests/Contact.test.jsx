import "@testing-library/jest-dom";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router";
import Contact from "../src/pages/Contact";
import ContactForm from "../src/components/ContactForm";
import { addDoc } from "firebase/firestore";
import { fetchCachedData } from "../src/lib/cache";

vi.mock("../src/lib/firebase", () => ({ db: {} }));

vi.mock("firebase/firestore", () => ({
  collection: vi.fn(),
  addDoc: vi.fn(),
  serverTimestamp: vi.fn(),
}));

vi.mock("../src/lib/cache", () => ({ fetchCachedData: vi.fn(), dataCache: {} }));

vi.mock("@marsidev/react-turnstile", () => ({
  Turnstile: ({ onSuccess }) => {
    // Automatically trigger onSuccess with a mock token to simulate successful captcha
    setTimeout(() => onSuccess("mock-turnstile-token"), 0);
    return <div data-testid="turnstile-mock" />;
  },
}));

global.fetch = vi.fn();

const EMPTY = { profile: null, projects: null, skills: null, setup: null, interests: null };

describe("Contact", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchCachedData.mockImplementation((type) => Promise.resolve(EMPTY[type] ?? null));
  });

  it("renders the standalone page with the under-construction panel", () => {
    render(<MemoryRouter><Contact /></MemoryRouter>);

    expect(screen.getByRole("heading", { name: /let's connect/i })).toBeInTheDocument();
    expect(screen.getByText(/under construction/i)).toBeInTheDocument();
    // The live mail form must NOT be rendered while the contact is disabled.
    expect(screen.queryByPlaceholderText("What should I call you?")).not.toBeInTheDocument();
  });
});

describe("ContactForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the under-construction panel instead of the form", () => {
    render(<ContactForm />);

    expect(screen.getByText(/under construction/i)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("What should I call you?")).not.toBeInTheDocument();
  });

  it("does not submit when the contact is under construction", async () => {
    render(<ContactForm />);

    // No submit button should exist while the form is disabled.
    expect(screen.queryByRole("button", { name: /Send Message/i })).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/under construction/i)).toBeInTheDocument();
    });

    expect(global.fetch).not.toHaveBeenCalled();
    expect(addDoc).not.toHaveBeenCalled();
  });
});