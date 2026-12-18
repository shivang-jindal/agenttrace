import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ExportButtons } from "../src/components/ExportButtons.tsx";

describe("ExportButtons", () => {
  it("links to real JSON, Markdown and HTML download endpoints", () => {
    render(<ExportButtons sessionId="ses_1" />);
    const json = screen.getByRole("link", { name: "Export JSON" });
    const markdown = screen.getByRole("link", { name: "Export Markdown" });
    const html = screen.getByRole("link", { name: "Export HTML" });
    expect(json.getAttribute("href")).toBe("/api/sessions/ses_1/export?format=json");
    expect(json.getAttribute("download")).toBe("ses_1.json");
    expect(markdown.getAttribute("href")).toBe("/api/sessions/ses_1/export?format=markdown");
    expect(markdown.getAttribute("download")).toBe("ses_1.md");
    expect(html.getAttribute("href")).toBe("/api/sessions/ses_1/export?format=html");
    expect(html.getAttribute("download")).toBe("ses_1.html");
  });
});
