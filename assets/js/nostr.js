// A tiny Nostr library: just enough secp256k1 and BIP-340 Schnorr to sign and
// verify events (NIP-01). Shared by the browser (comments.js) and the hourly
// scanner (comments.mjs). Not constant-time; only use it for throwaway keys.

const P = 2n ** 256n - 2n ** 32n - 977n;
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const G = [
  0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,
  0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n,
];

const mod = (a, m = P) => ((a % m) + m) % m;

function pow(base, exp) {
  let result = 1n;
  for (base = mod(base); exp > 0n; exp >>= 1n) {
    if (exp & 1n) result = (result * base) % P;
    base = (base * base) % P;
  }
  return result;
}

function inv(a) {
  // Extended Euclid
  let [r0, r1, s0, s1] = [mod(a), P, 1n, 0n];
  while (r1) {
    const q = r0 / r1;
    [r0, r1, s0, s1] = [r1, r0 - q * r1, s1, s0 - q * s1];
  }
  return mod(s0);
}

// Affine points; null is the point at infinity.
function add(p, q) {
  if (!p) return q;
  if (!q) return p;
  const [x1, y1] = p;
  const [x2, y2] = q;
  if (x1 === x2 && y1 !== y2) return null;
  const slope = x1 === x2 ? 3n * x1 * x1 * inv(2n * y1) : (y2 - y1) * inv(x2 - x1);
  const x3 = mod(slope * slope - x1 - x2);
  return [x3, mod(slope * (x1 - x3) - y1)];
}

function mul(p, k) {
  let result = null;
  for (; k > 0n; k >>= 1n) {
    if (k & 1n) result = add(result, p);
    p = add(p, p);
  }
  return result;
}

function liftX(x) {
  if (x >= P) return null;
  const c = mod(x ** 3n + 7n);
  const y = pow(c, (P + 1n) / 4n);
  if ((y * y) % P !== c) return null;
  return [x, y & 1n ? P - y : y];
}

export const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const fromHex = (hex) => Uint8Array.from(hex.match(/../g) || [], (b) => parseInt(b, 16));
const toBig = (bytes) => BigInt("0x" + toHex(bytes));
const big32 = (n) => n.toString(16).padStart(64, "0"); // as hex

// SHA-256 by hand, because crypto.subtle only exists on HTTPS and localhost.
// The constants are the fractional parts of the square and cube roots of the
// first 64 primes.
const PRIMES = [];
for (let n = 2; PRIMES.length < 64; n++) if (PRIMES.every((p) => n % p)) PRIMES.push(n);
const frac = (x) => ((x % 1) * 2 ** 32) >>> 0;
const K = PRIMES.map((p) => frac(Math.cbrt(p)));

function sha256(bytes) {
  const padded = new Uint8Array(((bytes.length + 8) >> 6 << 6) + 64);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, bytes.length / 2 ** 29);
  view.setUint32(padded.length - 4, bytes.length << 3);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  const hash = PRIMES.slice(0, 8).map((p) => frac(Math.sqrt(p)));
  const w = new Uint32Array(64);
  for (let block = 0; block < padded.length; block += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(block + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = w[i - 16] + s0 + w[i - 7] + s1;
    }
    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const t1 = (h + s1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [h, g, f, e, d, c, b, a] = [g, f, e, (d + t1) | 0, c, b, a, (t1 + t2) | 0];
    }
    [a, b, c, d, e, f, g, h].forEach((x, i) => (hash[i] = (hash[i] + x) | 0));
  }
  const out = new DataView(new ArrayBuffer(32));
  hash.forEach((x, i) => out.setUint32(i * 4, x));
  return new Uint8Array(out.buffer);
}

async function taggedHash(tag, hex) {
  const tagHash = toHex(await sha256(new TextEncoder().encode(tag)));
  return toBig(await sha256(fromHex(tagHash + tagHash + hex)));
}

export function generateKey() {
  for (;;) {
    const key = crypto.getRandomValues(new Uint8Array(32));
    if (toBig(key) > 0n && toBig(key) < N) return toHex(key);
  }
}

export const getPublicKey = (secretKey) => big32(mul(G, BigInt("0x" + secretKey))[0]);

async function schnorrSign(msg, secretKey) {
  let d = BigInt("0x" + secretKey);
  const [px, py] = mul(G, d);
  if (py & 1n) d = N - d;
  const aux = await taggedHash("BIP0340/aux", toHex(crypto.getRandomValues(new Uint8Array(32))));
  let k = mod(await taggedHash("BIP0340/nonce", big32(d ^ aux) + big32(px) + msg), N);
  const [rx, ry] = mul(G, k);
  if (ry & 1n) k = N - k;
  const e = mod(await taggedHash("BIP0340/challenge", big32(rx) + big32(px) + msg), N);
  return big32(rx) + big32(mod(k + e * d, N));
}

export async function schnorrVerify(msg, publicKey, sig) {
  const hex64 = /^[0-9a-f]{64}$/;
  if (!hex64.test(msg) || !hex64.test(publicKey) || !/^[0-9a-f]{128}$/.test(sig)) return false;
  const p = liftX(BigInt("0x" + publicKey));
  const r = BigInt("0x" + sig.slice(0, 64));
  const s = BigInt("0x" + sig.slice(64));
  if (!p || r >= P || s >= N) return false;
  const e = mod(await taggedHash("BIP0340/challenge", big32(r) + publicKey + msg), N);
  const point = add(mul(G, s), mul(p, N - e));
  return !!point && !(point[1] & 1n) && point[0] === r;
}

async function eventId({ pubkey, created_at, kind, tags, content }) {
  const serialized = JSON.stringify([0, pubkey, created_at, kind, tags, content]);
  return toHex(await sha256(new TextEncoder().encode(serialized)));
}

// Fill in pubkey, id, and sig on an event with kind, created_at, tags, content.
export async function signEvent(event, secretKey) {
  event.pubkey = getPublicKey(secretKey);
  event.id = await eventId(event);
  event.sig = await schnorrSign(event.id, secretKey);
  return event;
}

export async function verifyEvent(event) {
  try {
    return event.id === (await eventId(event)) && (await schnorrVerify(event.id, event.pubkey, event.sig));
  } catch {
    return false;
  }
}

// Comments are NIP-22 (kind 1111) events scoped to a web page with an "I"
// tag. Replies point at their parent comment with an "e" tag. The author's
// display name rides along in a "name" tag, and an "r" tag with the site URL
// lets the scanner ask relays for every comment on the site at once.
export const COMMENT_KIND = 1111;
export const MAX_NAME = 50;
export const MAX_CONTENT = 5000;

export const tagValue = (event, name) => event.tags.find((tag) => tag[0] === name)?.[1];

// Cheap structural checks; returns the page URL the comment is on, or null.
export function commentPage(event, site) {
  const ok =
    event &&
    event.kind === COMMENT_KIND &&
    Number.isInteger(event.created_at) &&
    event.created_at < Date.now() / 1000 + 600 &&
    typeof event.content === "string" &&
    event.content.trim() &&
    event.content.length <= MAX_CONTENT &&
    Array.isArray(event.tags) &&
    event.tags.every((tag) => Array.isArray(tag) && tag.every((v) => typeof v === "string")) &&
    (tagValue(event, "name") || "").length <= MAX_NAME;
  if (!ok) return null;
  const page = tagValue(event, "I") || "";
  return page.startsWith(site + "/") ? page : null;
}
