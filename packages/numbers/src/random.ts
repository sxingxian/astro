/** A seeded generator of floats in [0, 1). */
export type Rand = () => number;

/** xoshiro128** seeded from the first 16 bytes of `seed`. Same bytes, same sequence, on every runtime. */
export function seededRand(seed: Uint8Array): Rand {
  if (seed.length < 16) throw new RangeError("seed needs 16 bytes");
  const v = new DataView(seed.buffer, seed.byteOffset, 16);
  let a = v.getUint32(0);
  let b = v.getUint32(4);
  let c = v.getUint32(8);
  let d = v.getUint32(12);
  if (!(a | b | c | d)) a = 1;
  return () => {
    const r = Math.imul(rotl(Math.imul(b, 5), 7), 9) >>> 0;
    const t = b << 9;
    c ^= a;
    d ^= b;
    b ^= c;
    a ^= d;
    c ^= t;
    d = rotl(d, 11);
    return r / 4294967296;
  };
}

const rotl = (x: number, k: number) => (x << k) | (x >>> (32 - k));

const encoder = new TextEncoder();

/** HMAC-SHA256(key, message) with Web Crypto, which Workers, browsers and Node 22 all have. */
export async function hmacSeed(key: string, message: string): Promise<Uint8Array> {
  // The API checks the production key is long and random (NUMBERS_SEED_KEY); here it only has to exist.
  if (typeof key !== "string" || key.length === 0) throw new RangeError("the seed key is required");
  const k = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, encoder.encode(message)));
}
