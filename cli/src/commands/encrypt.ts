import { existsSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import type { Flags } from "../args.ts";
import { flagBool } from "../args.ts";
import { decryptBytes, encryptBytes, isEncrypted } from "../crypto.ts";
import { CliError } from "../errors.ts";
import type { CliIo } from "../io.ts";
import { confirm, requirePassphrase } from "../passphrase.ts";

export type Conversion = "converted" | "already";

/**
 * Encrypt or decrypt one file in place, keeping the original as <file>.bak.
 * Refuses to overwrite an existing backup - it is never deleted.
 */
export async function convertFile(
  file: string,
  direction: "encrypt" | "decrypt",
  passphrase: string,
): Promise<Conversion> {
  let data: Buffer;
  try {
    data = await readFile(file);
  } catch (error) {
    throw new CliError(`cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
  const encrypted = isEncrypted(data);
  if ((direction === "encrypt") === encrypted) return "already";

  let contents: Buffer;
  if (direction === "encrypt") {
    contents = encryptBytes(data, passphrase);
  } else {
    try {
      contents = decryptBytes(data, passphrase);
    } catch (error) {
      throw new CliError(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const backup = `${file}.bak`;
  if (existsSync(backup)) {
    throw new CliError(`backup already exists: ${backup}. Move it away first - it is never deleted automatically.`);
  }
  await rename(file, backup);
  try {
    await writeFile(file, contents, { mode: 0o600 });
  } catch (error) {
    // Put the original back rather than leaving it only in the .bak.
    await rename(backup, file);
    throw error;
  }
  return "converted";
}

export async function runEncrypt(
  positionals: string[],
  flags: Flags,
  io: CliIo,
  direction: "encrypt" | "decrypt",
): Promise<number> {
  const file = positionals[0];
  if (!file) throw new CliError(`usage: agenttrace ${direction} <file> [--yes]`);
  if (positionals[1] !== undefined) throw new CliError(`unexpected argument: ${positionals[1]}`);
  // Resolve the passphrase first: no point asking for confirmation without a key.
  const passphrase = requirePassphrase();
  const verb = direction === "encrypt" ? "Encrypt" : "Decrypt";
  const question = `${verb} ${file}? The original is kept as ${file}.bak. [y/N] `;
  if (!flagBool(flags, "yes") && !(process.stdin.isTTY && confirm(question))) {
    throw new CliError("aborted, nothing changed (pass --yes to convert without confirmation)");
  }
  const result = await convertFile(file, direction, passphrase);
  if (result === "already") {
    io.stdout(direction === "encrypt" ? "already encrypted" : "already plain");
  } else {
    io.stdout(`${direction === "encrypt" ? "encrypted" : "decrypted"} ${file} (original kept as ${file}.bak)`);
  }
  return 0;
}
