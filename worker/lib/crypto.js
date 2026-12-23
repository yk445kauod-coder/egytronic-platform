// Hashing, token generation and password storage. WebCrypto only, no imports.

export const PBKDF2_ROUNDS = 100000;

export const sha256 = async (value) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
};

export const hashIp = async (ip, salt) => (await sha256(`${salt}:${ip}`)).slice(0, 24);

export const toB64 = (bytes) => btoa(String.fromCharCode(...bytes));
export const fromB64 = (value) => Uint8Array.from(atob(value), (ch) => ch.charCodeAt(0));

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: PBKDF2_ROUNDS, hash: "SHA-256" },
    key,
    256
  );
  return `pbkdf2$${PBKDF2_ROUNDS}$${toB64(salt)}$${toB64(new Uint8Array(bits))}`;
}

export async function checkPassword(password, stored) {
  const [scheme, rounds, salt, expected] = String(stored || "").split("$");
  if (scheme !== "pbkdf2" || !salt || !expected) return false;
  const cost = Number(rounds) || PBKDF2_ROUNDS;
  if (cost > PBKDF2_ROUNDS) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: fromB64(salt), iterations: cost, hash: "SHA-256" },
      key,
      256
    )
  );
  const want = fromB64(expected);
  if (bits.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < bits.length; i += 1) diff |= bits[i] ^ want[i];
  return diff === 0;
}

export const tempPassword = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");

export const sessionCookie = (id, maxAge) =>
  `${SESSION_COOKIE}=${id}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

export const b64url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export const randomToken = (prefix) => prefix + b64url(crypto.getRandomValues(new Uint8Array(32)));

export const s256 = async (verifier) =>
  b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
