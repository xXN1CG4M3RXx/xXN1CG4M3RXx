import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import { MemoryRouter } from "react-router";
import Footer from "../src/components/Footer";

describe("Footer", () => {
  it("prints the copyright line with the current year", () => {
    render(
      <MemoryRouter>
        <Footer />
      </MemoryRouter>
    );

    expect(
      screen.getByText(new RegExp(`© ${new Date().getFullYear()} n1code`))
    ).toBeInTheDocument();
  });

  it("links to the imprint and the privacy notice", () => {
    render(
      <MemoryRouter>
        <Footer />
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: /^imprint$/i })).toHaveAttribute("href", "/imprint");
    expect(screen.getByRole("link", { name: /^privacy$/i })).toHaveAttribute("href", "/privacy");
  });
});
