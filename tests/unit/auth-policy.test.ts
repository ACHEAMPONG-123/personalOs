import { describe, expect, it } from "vitest";
import {
  isLoginRateLimited,
  isReauthFresh,
  LOGIN_MAX_FAILED_ATTEMPTS,
  normalizeEmail,
  validatePasswordStrength,
} from "@/domain/auth/policy";

describe("auth policy domain", () => {
  it("normalizes emails consistently", () => {
    expect(normalizeEmail("  Owner@Personal-OS.LOCAL ")).toBe("owner@personal-os.local");
  });

  it("enforces password length boundaries", () => {
    expect(validatePasswordStrength("short").valid).toBe(false);
    expect(validatePasswordStrength("1234567890").valid).toBe(true);
    expect(validatePasswordStrength("a".repeat(257)).valid).toBe(false);
  });

  it("triggers rate limiting at configured threshold", () => {
    expect(isLoginRateLimited(LOGIN_MAX_FAILED_ATTEMPTS - 1)).toBe(false);
    expect(isLoginRateLimited(LOGIN_MAX_FAILED_ATTEMPTS)).toBe(true);
    expect(isLoginRateLimited(LOGIN_MAX_FAILED_ATTEMPTS + 2)).toBe(true);
  });

  it("evaluates re-authentication freshness window accurately", () => {
    const now = new Date("2026-12-19T12:00:00.000Z");
    expect(isReauthFresh(null, now, 15)).toBe(false);
    expect(isReauthFresh(new Date("2026-12-19T11:50:00.000Z"), now, 15)).toBe(true);
    expect(isReauthFresh(new Date("2026-12-19T11:44:59.000Z"), now, 15)).toBe(false);
    expect(isReauthFresh(new Date("2026-12-19T12:05:00.000Z"), now, 15)).toBe(false);
  });
});
