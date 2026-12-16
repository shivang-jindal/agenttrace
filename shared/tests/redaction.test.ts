import { describe, expect, it } from "vitest";
import { redactDeep, redactString } from "../src/redaction.ts";

describe("redaction", () => {
  it("redacts provider API keys", () => {
    const result = redactString("key sk-ant-api03-abcdefghijklmnop and sk-proj-abcdefghijklmnopqrstuvwx");
    expect(result.value).not.toContain("sk-ant-api03");
    expect(result.value).not.toContain("sk-proj");
    expect(result.hits.map((hit) => hit.rule)).toEqual(["anthropic-key", "openai-key"]);
  });

  it("redacts GitHub tokens and does not stack with secret assignment", () => {
    const result = redactString("GITHUB_TOKEN=ghp_abcdefghijklmnopqrstuvwxyz012345");
    expect(result.value).toBe("GITHUB_TOKEN=[REDACTED:github-token]");
    expect(result.hits.find((hit) => hit.rule === "github-token")?.count).toBe(1);
    expect(result.hits.find((hit) => hit.rule === "secret-assignment")).toBeUndefined();
  });

  it("redacts emails, bearer tokens and URL credentials", () => {
    const result = redactString(
      "mail dev@example.com with Authorization: Bearer abcdefghijklmnopqrstuvwxyz and https://user:pass@example.org/repo",
    );
    expect(result.value).toContain("[REDACTED:email]");
    expect(result.value).toContain("Bearer [REDACTED:bearer]");
    expect(result.value).toContain("//[REDACTED:credentials]@example.org");
  });

  it("redacts private key blocks", () => {
    const block = "-----BEGIN RSA PRIVATE KEY-----\nMIIEow\n-----END RSA PRIVATE KEY-----";
    const result = redactString(`before ${block} after`);
    expect(result.value).toBe("before [REDACTED:private-key] after");
  });

  it("redacts generic secret assignments", () => {
    const result = redactString("PASSWORD=hunter2hunter2 and API_KEY: 'abcd1234efgh'");
    expect(result.value).toContain("PASSWORD=[REDACTED:secret]");
    expect(result.value).toContain("API_KEY=[REDACTED:secret]");
  });

  it("leaves ordinary prose alone", () => {
    const text = "The deployment finished in 3 seconds; see the README for details.";
    const result = redactString(text);
    expect(result.value).toBe(text);
    expect(result.hits).toEqual([]);
  });

  it("walks nested structures and reports counts", () => {
    const result = redactDeep({
      session: { user: "a@b.com" },
      events: [{ text: "token ghp_abcdefghijklmnopqrstuvwxyz012345" }, { ok: true, n: 3 }],
    });
    expect(result.count).toBe(2);
    expect(result.value.session.user).toBe("[REDACTED:email]");
    expect(result.value.events[1]).toEqual({ ok: true, n: 3 });
  });
});
