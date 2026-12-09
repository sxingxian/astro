import { decryptKey, encryptKey } from "@astro/server";
import type { StoredBirth } from "@astro/ziwei";

/**
 * The birth details on a Zi Wei reader request (Part D2), sealed under ZIWEI_DATA_KEY with the reading id bound in.
 * Only the reader holding the request opens them; the 5-minute sweep wipes them once the request closes.
 */
const aad = (readingId: string) => `paid_reading_birth:${readingId}`;

export async function sealBirth(keyHex: string, readingId: string, b: StoredBirth): Promise<Uint8Array> {
  const { ciphertext, iv } = await encryptKey(keyHex, JSON.stringify(b), aad(readingId));
  const out = new Uint8Array(iv.length + ciphertext.length);
  out.set(iv);
  out.set(ciphertext, iv.length);
  return out;
}

export async function openBirth(keyHex: string, readingId: string, sealed: Uint8Array): Promise<StoredBirth> {
  const b = new Uint8Array(sealed);
  return JSON.parse(await decryptKey(keyHex, { iv: b.subarray(0, 12), ciphertext: b.subarray(12) }, aad(readingId))) as StoredBirth;
}
