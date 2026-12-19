import { describe, expect, it } from "vitest";
import { sanitizeLogMeta } from "@/server/logging/logger";

describe("structured log redaction", () => {
  it("redacts passwords, tokens, cookies, prayer and journal text recursively", () => {
    const sanitized = sanitizeLogMeta({
      userId: "u-1",
      password: "super-secret-password",
      nested: {
        accessToken: "abc",
        refresh_token: "xyz",
        prayerText: "private prayer",
        journal: "private journal",
        cookie: "pos_session=secret",
        safeField: "ok",
      },
    }) as Record<string, unknown>;

    expect(sanitized.userId).toBe("u-1");
    expect(sanitized.password).toBe("[REDACTED]");
    const nested = sanitized.nested as Record<string, unknown>;
    expect(nested.accessToken).toBe("[REDACTED]");
    expect(nested.refresh_token).toBe("[REDACTED]");
    expect(nested.prayerText).toBe("[REDACTED]");
    expect(nested.journal).toBe("[REDACTED]");
    expect(nested.cookie).toBe("[REDACTED]");
    expect(nested.safeField).toBe("ok");
  });
});
