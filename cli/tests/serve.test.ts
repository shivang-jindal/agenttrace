import { describe, expect, it } from "vitest";
import { defaultUiDir, startServer } from "../src/commands/serve.ts";

describe("serve command", () => {
  it("starts the API on an ephemeral port", async () => {
    const handle = await startServer({ port: 0, host: "127.0.0.1", dbPath: ":memory:" });
    try {
      expect(handle.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
      const response = await fetch(`${handle.url}/api/health`);
      expect(response.status).toBe(200);
      const body = (await response.json()) as { ok: boolean; frontend: string };
      expect(body).toMatchObject({ ok: true, frontend: "not-built" });
    } finally {
      await handle.close();
    }
  });

  it("defaults the UI directory to client/dist", () => {
    expect(defaultUiDir().replace(/\\/g, "/")).toMatch(/client\/dist$/);
  });
});
