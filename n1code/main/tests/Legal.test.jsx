import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { MemoryRouter } from "react-router";
import Legal, { PrivacyPage, ImprintPage } from "../src/pages/Legal";
import { CONTROLLER } from "../src/content/legal";

const CACHE_KEYS = [
  "n1code_cache_profile",
  "n1code_cache_projects",
  "n1code_cache_skills",
  "n1code_cache_setup",
  "n1code_cache_interests",
];

describe("Legal routes", () => {
  it("renders the privacy notice", () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { level: 1, name: /privacy notice/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /what is collected/i })).toBeInTheDocument();
    expect(screen.getByText(/last updated/i)).toBeInTheDocument();
    expect(screen.queryByText("404")).not.toBeInTheDocument();
  });

  it("names the browser storage keys and the FDPIC in the privacy notice", () => {
    const { container } = render(
      <MemoryRouter>
        <Legal kind="privacy" />
      </MemoryRouter>
    );

    const text = container.textContent;

    CACHE_KEYS.forEach((key) => expect(text).toContain(key));
    expect(text).toContain("hasTrackedView");

    expect(text).toMatch(/FDPIC/);
    expect(text).toMatch(/no tracking cookies/i);
    expect(text).toMatch(/currently disabled/i);
    expect(text).toContain(CONTROLLER.email);
  });

  it("renders the imprint with the controller's name and email", () => {
    const { container } = render(
      <MemoryRouter>
        <ImprintPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { level: 1, name: /imprint/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /responsible for this site/i })).toBeInTheDocument();
    expect(container.textContent).toContain(CONTROLLER.name);
    expect(container.textContent).toContain(CONTROLLER.email);
    expect(screen.queryByText("404")).not.toBeInTheDocument();
  });

  it("links back to the overview", () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: /overview/i })).toHaveAttribute("href", "/");
  });
});
