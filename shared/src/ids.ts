const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";

/**
 * Generate a roughly time-sortable, URL-safe identifier.
 * Not a formal ULID, but the same idea: millisecond timestamp first, then
 * 128 bits of randomness from the platform CSPRNG.
 */
export function newId(prefix?: string): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  const time = Date.now().toString(32).padStart(9, "0");
  let random = "";
  for (const byte of bytes) random += ALPHABET[byte % 32];
  return prefix ? `${prefix}_${time}${random}` : `${time}${random}`;
}

export const newSessionId = (): string => newId("ses");
export const newEventId = (): string => newId("evt");
export const newSpanId = (): string => newId("spn");
export const newFileChangeId = (): string => newId("fil");
