import { NextResponse } from "next/server";
import { getServerEnv } from "@/server/config/env";
import { DEFAULT_TIMEZONE } from "@/domain/time/timezone";

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

/**
 * Returns a standardized success JSON response carrying authoritative server UTC time.
 * Time complexity: O(s) where s = serialized payload size. Space complexity: O(s).
 */
export function jsonSuccess<T>(data: T, status: number = 200): NextResponse {
  return NextResponse.json(
    {
      data,
      meta: {
        serverTimeUtc: new Date().toISOString(),
        timezone: DEFAULT_TIMEZONE,
      },
    },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * Returns a standardized error JSON response without leaking stack traces or internals.
 * Time complexity: O(d) where d = optional details size. Space complexity: O(d).
 */
export function jsonError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): NextResponse<ApiErrorBody> {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * Verifies Origin header on state-changing requests against ALLOWED_ORIGINS
 * to mitigate cross-site request forgery (CSRF).
 * Allows same-origin missing Origin only when Sec-Fetch-Site is 'same-origin' or 'none'.
 * Time complexity: O(1) Set lookup. Space complexity: O(1).
 */
export function verifyCsrfOrigin(request: Request): boolean {
  const env = getServerEnv();
  const origin = request.headers.get("origin");
  if (origin) {
    return env.allowedOriginsSet.has(origin.trim().toLowerCase());
  }
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite === "same-origin" || secFetchSite === "none") {
    return true;
  }
  // Reject ambiguous browser mutations lacking both Origin and same-origin Fetch Metadata
  return false;
}

/**
 * Extracts client IP safely behind the local Apache reverse proxy.
 * Uses only the last proxy-appended entry when X-Forwarded-For is set.
 * Time complexity: O(n) where n = header length. Space complexity: O(1).
 */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((p) => p.trim()).filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) return last.slice(0, 64);
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim().slice(0, 64);
  return "127.0.0.1";
}
