import { describe, expect, it } from "vitest";
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  verifyPassword,
} from "@/server/security/password";

describe("password & token security helpers", () => {
  it("hashes with unique random salts and verifies accurately", async () => {
    const h1 = await hashPassword("correct-horse-battery-staple");
    const h2 = await hashPassword("correct-horse-battery-staple");
    expect(h1).not.toBe(h2);
    expect(h1.startsWith("scrypt$16384$8$1$")).toBe(true);
    expect(await verifyPassword("correct-horse-battery-staple", h1)).toBe(true);
    expect(await verifyPassword("wrong-password", h1)).toBe(false);
    expect(await verifyPassword("anything", "invalid-format")).toBe(false);
  });

  it("generates opaque tokens whose SHA-256 digests match deterministically", () => {
    const { rawToken, tokenHash } = generateOpaqueToken();
    expect(rawToken.length).toBeGreaterThanOrEqual(40);
    expect(tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(hashOpaqueToken(rawToken)).toBe(tokenHash);
  });
});
