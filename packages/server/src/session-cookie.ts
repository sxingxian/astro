const enc = new TextEncoder();
const keys = new Map<string, Promise<CryptoKey>>();
const keyFor = (secret: string) => {
  let k = keys.get(secret);
  if (!k) keys.set(secret, (k = crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"])));
  return k;
};
const patterns = new Map<string, RegExp>();
const patternFor = (name: string) => {
  let p = patterns.get(name);
  if (!p) patterns.set(name, (p = new RegExp(`(?:^|;\\s*)${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}=([^;]+)`)));
  return p;
};

/**
 * The session token from a Better Auth sign-in cookie (`token.base64(HMAC-SHA-256(secret, token))`, URL-encoded),
 * if its signature is genuine. Better Auth names the cookie `<prefix>.session_token`, with `__Secure-` in front on
 * https; only that one name is read, as Better Auth does, so a same-named cookie planted by a sibling subdomain can
 * never stand in for the real one. Never throws.
 */
export async function readSessionCookie(cookieHeader: string | null | undefined, secret: string, secure: boolean, prefix: string): Promise<string | null> {
  const m = cookieHeader ? patternFor(`${secure ? "__Secure-" : ""}${prefix}.session_token`).exec(cookieHeader) : null;
  if (!m?.[1]) return null;
  let value: string;
  try {
    value = decodeURIComponent(m[1]);
  } catch {
    return null;
  }
  const dot = value.lastIndexOf(".");
  if (dot <= 0) return null;
  const token = value.slice(0, dot);
  let sig: Uint8Array<ArrayBuffer>;
  try {
    sig = Uint8Array.from(atob(value.slice(dot + 1)), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  return (await crypto.subtle.verify("HMAC", await keyFor(secret), sig, enc.encode(token))) ? token : null;
}
