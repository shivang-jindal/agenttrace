import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runEncrypt } from "../src/commands/encrypt.ts";
import { runExport } from "../src/commands/export.ts";
import { runImport } from "../src/commands/import.ts";
import { decryptText, encryptText, isEncrypted } from "../src/crypto.ts";
import { PASSPHRASE_ENV } from "../src/passphrase.ts";
import { claudeLog, fakeIo, tempDir } from "./helpers.ts";

const PASSPHRASE = "correct horse battery staple";

describe("crypto", () => {
  it("round-trips text and marks the file with a magic header", () => {
    const data = encryptText("hello", PASSPHRASE);
    expect(isEncrypted(data)).toBe(true);
    expect(decryptText(data, PASSPHRASE)).toBe("hello");
    expect(isEncrypted(Buffer.from("plain"))).toBe(false);
  });

  it("fails closed on a wrong passphrase", () => {
    expect(() => decryptText(encryptText("secret", PASSPHRASE), "wrong")).toThrow(/decryption failed/);
  });

  it("fails authentication on tampered ciphertext", () => {
    const tampered = Buffer.from(encryptText("secret", PASSPHRASE));
    const last = tampered.length - 1;
    tampered.writeUInt8(tampered.readUInt8(last) ^ 0xff, last);
    expect(() => decryptText(tampered, PASSPHRASE)).toThrow(/decryption failed/);
  });

  it("uses a fresh IV for every encryption", () => {
    expect(encryptText("same", PASSPHRASE)).not.toEqual(encryptText("same", PASSPHRASE));
  });
});

describe("encryption in the CLI", () => {
  let temp: ReturnType<typeof tempDir> | undefined;
  let saved: string | undefined;

  beforeEach(() => {
    saved = process.env[PASSPHRASE_ENV];
    process.env[PASSPHRASE_ENV] = PASSPHRASE;
    temp = tempDir();
  });
  afterEach(() => {
    if (saved === undefined) delete process.env[PASSPHRASE_ENV];
    else process.env[PASSPHRASE_ENV] = saved;
    temp?.cleanup();
    temp = undefined;
  });

  it("encrypt converts a file and keeps a .bak, decrypt restores it", async () => {
    const { dir } = temp!;
    const file = join(dir, "log.jsonl");
    writeFileSync(file, claudeLog);
    const io = fakeIo();

    expect(await runEncrypt([file], { yes: true }, io, "encrypt")).toBe(0);
    expect(isEncrypted(readFileSync(file))).toBe(true);
    expect(readFileSync(`${file}.bak`, "utf8")).toBe(claudeLog);
    expect(io.stdoutLines[0]).toContain("encrypted");

    const again = fakeIo();
    await runEncrypt([file], { yes: true }, again, "encrypt");
    expect(again.stdoutLines[0]).toBe("already encrypted");

    // A .bak is never overwritten; clear the one from the encrypt step.
    rmSync(`${file}.bak`);
    expect(await runEncrypt([file], { yes: true }, fakeIo(), "decrypt")).toBe(0);
    expect(readFileSync(file, "utf8")).toBe(claudeLog);
    expect(isEncrypted(readFileSync(`${file}.bak`))).toBe(true);
  });

  it("refuses to overwrite an existing .bak", async () => {
    const { dir } = temp!;
    const file = join(dir, "log.jsonl");
    writeFileSync(file, claudeLog);
    writeFileSync(`${file}.bak`, "keep me");
    await expect(runEncrypt([file], { yes: true }, fakeIo(), "encrypt")).rejects.toThrow(/backup already exists/);
    expect(readFileSync(`${file}.bak`, "utf8")).toBe("keep me");
  });

  it("refuses to convert without confirmation or --yes", async () => {
    const { dir } = temp!;
    const file = join(dir, "log.jsonl");
    writeFileSync(file, claudeLog);
    await expect(runEncrypt([file], {}, fakeIo(), "encrypt")).rejects.toThrow(/aborted/);
    expect(readFileSync(file, "utf8")).toBe(claudeLog);
  });

  it("import decrypts an encrypted log file", async () => {
    const { dir, dbPath } = temp!;
    const file = join(dir, "log.jsonl.enc");
    writeFileSync(file, encryptText(claudeLog, PASSPHRASE));
    const io = fakeIo();
    expect(await runImport([file], { db: dbPath }, io)).toBe(0);
    expect(io.stdoutLines.join("\n")).toContain("Imported");
  });

  it("import fails closed with a wrong passphrase", async () => {
    const { dir, dbPath } = temp!;
    const file = join(dir, "log.jsonl.enc");
    writeFileSync(file, encryptText(claudeLog, PASSPHRASE));
    process.env[PASSPHRASE_ENV] = "wrong";
    await expect(runImport([file], { db: dbPath }, fakeIo())).rejects.toThrow(/decryption failed/);
  });

  it("export --encrypt writes an encrypted file that decrypts to the export", async () => {
    const { dir, dbPath } = temp!;
    const seed = join(dir, "seed.jsonl");
    writeFileSync(seed, claudeLog);
    await runImport([seed], { db: dbPath }, fakeIo());

    const out = join(dir, "session.json.enc");
    const io = fakeIo();
    expect(await runExport(["ses_cli"], { db: dbPath, format: "json", out, encrypt: true }, io)).toBe(0);
    expect(io.stdoutLines[0]).toContain("encrypted");
    const data = readFileSync(out);
    expect(isEncrypted(data)).toBe(true);
    expect((JSON.parse(decryptText(data, PASSPHRASE)) as { session: { id: string } }).session.id).toBe("ses_cli");
  });

  it("export --encrypt needs --out", async () => {
    const { dbPath } = temp!;
    await expect(runExport(["ses_cli"], { db: dbPath, encrypt: true }, fakeIo())).rejects.toThrow(/--encrypt needs --out/);
  });
});
