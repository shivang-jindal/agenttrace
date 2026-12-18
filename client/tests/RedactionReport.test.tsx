import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RedactionReport } from "../src/components/RedactionReport.tsx";

const hits = [
  { rule: "email", label: "Email address", count: 2 },
  { rule: "github-token", label: "GitHub token", count: 1 },
];

describe("RedactionReport", () => {
  it("lists every rule that fired with its count", () => {
    render(<RedactionReport hits={hits} total={3} />);
    expect(screen.getByText("Redaction report")).toBeTruthy();
    expect(screen.getByText("Email address")).toBeTruthy();
    expect(screen.getByText("github-token")).toBeTruthy();
    expect(screen.getByText("×2")).toBeTruthy();
    expect(screen.getByText("×1")).toBeTruthy();
    expect(screen.getByText(/best-effort/)).toBeTruthy();
  });

  it("is honest when only a total is known", () => {
    render(<RedactionReport hits={[]} total={4} />);
    expect(screen.getByText(/predates per-rule redaction details/)).toBeTruthy();
  });

  it("renders nothing when nothing was redacted", () => {
    const { container } = render(<RedactionReport hits={[]} total={0} />);
    expect(container.innerHTML).toBe("");
  });
});
