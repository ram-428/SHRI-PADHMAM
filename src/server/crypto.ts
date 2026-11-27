import { createHash, randomBytes, scrypt, timingSafeEqual, type BinaryLike } from "node:crypto";

/** Random public id such as `usr_Q2x9…` (8–32 chars, matches publicIdSchema). */
export function newPublicId(prefix: string): string {
  return `${prefix}_${randomBytes(12).toString("base64url")}`;
}

/** Opaque random token for cookies and reset links. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

const SCRYPT_KEYLEN = 64;

function scryptAsync(password: BinaryLike, salt: BinaryLike): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, SCRYPT_KEYLEN, { N: 16384, r: 8, p: 1 }, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

/** Password hash in the form `scrypt$<salt>$<hash>` (Node's built-in scrypt, no native addon). */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password.normalize("NFKC"), salt);
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltText, hashText] = stored.split("$");
  if (scheme !== "scrypt" || !saltText || !hashText) return false;
  const expected = Buffer.from(hashText, "base64url");
  const actual = await scryptAsync(password.normalize("NFKC"), Buffer.from(saltText, "base64url"));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Readable temporary password that satisfies every built-in password policy. */
export function temporaryPassword(): string {
  const pick = (chars: string) => chars[randomBytes(1)[0]! % chars.length]!;
  const body = Array.from({ length: 8 }, () => pick("abcdefghjkmnpqrstuvwxyz23456789")).join("");
  return `${pick("ABCDEFGHJKLMNPQRSTUVWXYZ")}${body}${pick("23456789")}${pick("#@$%&*")}Aa1`;
}
