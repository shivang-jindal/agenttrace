import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TokenPanel } from "../src/components/TokenPanel.tsx";
import { tokens, toolStat } from "./fixtures.ts";

describe("TokenPanel", () => {
  it("renders token totals, cost, duration and tool counts", () => {
    render(<TokenPanel tokens={tokens} costUsd={0.5} durationMs={6000} tools={[toolStat]} />);
    expect(screen.getByText("1.0k")).toBeTruthy();
    expect(screen.getByText("1.7k")).toBeTruthy();
    expect(screen.getByText("$0.50")).toBeTruthy();
    expect(screen.getByText("6.00s")).toBeTruthy();
    expect(screen.getByText("Cost estimate")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Token and cost summary" })).toBeTruthy();
  });
});
