import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getServerEnv } from "@/server/config/env";

const MASTER_KEY_FILENAME = "oauth-master.key";

/**
 * Loads or generates a 256-bit local master key stored strictly outside the DB and VCS
 * under STORAGE_ROOT/keys/oauth-master.key.
 * Time complexity: O(1). Space complexity: O(1).
 */
function getOrCreateMasterKey(): Buffer {
  const env = getServerEnv();
  const keyDir = path.join(env.STORAGE_ROOT, "keys");
  if (!fs.existsSync(keyDir)) fs.mkdirSync(keyDir, { recursive: true });
  const keyPath = path.join(keyDir, MASTER_KEY_FILENAME);

  if (fs.existsSync(keyPath)) {
    const hex = fs.readFileSync(keyPath, "utf8").trim();
    const buf = Buffer.from(hex, "hex");
    if (buf.length === 32) return buf;
  }

  const fresh = crypto.randomBytes(32);
  fs.writeFileSync(keyPath, fresh.toString("hex"), { encoding: "utf8", mode: 0o600 });
  return fresh;
}

/**
 * Encrypts sensitive OAuth token JSON using AES-256-GCM with a random 12-byte IV.
 * Output format: `v1:<ivHex>:<tagHex>:<ciphertextHex>`
 * Time complexity: O(n) where n = plaintext length. Space complexity: O(n).
 */
export function encryptSecretJson(payload: Record<string, unknown>): string {
  const key = getOrCreateMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Decrypts AES-256-GCM encrypted OAuth token JSON.
 * Time complexity: O(n). Space complexity: O(n).
 */
export function decryptSecretJson<T = Record<string, unknown>>(blob: string): T {
  const parts = blob.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Unsupported encrypted token format.");
  }
  const key = getOrCreateMasterKey();
  const iv = Buffer.from(parts[1]!, "hex");
  const tag = Buffer.from(parts[2]!, "hex");
  const ciphertext = Buffer.from(parts[3]!, "hex");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(decrypted.toString("utf8")) as T;
}
