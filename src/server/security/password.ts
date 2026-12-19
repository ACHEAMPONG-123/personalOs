import crypto from "node:crypto";

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS: crypto.ScryptOptions = {
  N: 16384,
  r: 8,
  p: 1,
  maxmem: 64 * 1024 * 1024,
};

/**
 * Hashes a password using Node.js built-in scrypt with a unique 16-byte random salt.
 * Avoids native C++ build dependencies on Windows while staying memory-hard.
 * Format: scrypt$N$r$p$<saltHex>$<hashHex>
 * Time complexity: O(N * r * p) CPU & memory-hard by design.
 * Space complexity: O(N * r).
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt.toString("hex")}$${derived.toString("hex")}`;
}

/**
 * Verifies a password against a stored scrypt hash using constant-time comparison.
 * Time complexity: O(N * r * p).
 * Space complexity: O(N * r).
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const saltHex = parts[4];
  const hashHex = parts[5];
  if (!n || !r || !p || !saltHex || !hashHex) return false;

  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(hashHex, "hex");
  const actual = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      expected.length,
      { N: n, r, p, maxmem: 64 * 1024 * 1024 },
      (err, key) => {
        if (err) reject(err);
        else resolve(key);
      },
    );
  });

  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

/**
 * Generates a cryptographically strong opaque token (32 bytes base64url) and its SHA-256 hex digest.
 * Only the digest is persisted in the database.
 * Time complexity: O(1). Space complexity: O(1).
 */
export function generateOpaqueToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashOpaqueToken(rawToken);
  return { rawToken, tokenHash };
}

/**
 * Computes SHA-256 hex hash of an opaque session token for constant-size DB lookup.
 * Time complexity: O(n) where n = token length. Space complexity: O(1).
 */
export function hashOpaqueToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}
