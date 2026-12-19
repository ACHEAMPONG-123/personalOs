import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentSession } from "@/server/auth/sessions";
import { getServerEnv } from "@/server/config/env";
import { jsonError } from "@/server/security/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    return jsonError(
      422,
      "GOOGLE_OAUTH_NOT_CONFIGURED",
      "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local to connect Google Calendar.",
    );
  }

  const url = new URL(request.url);
  const redirectUri = `${url.origin}/api/v1/calendar/auth/callback`;
  const state = crypto.randomBytes(24).toString("base64url");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set(
    "scope",
    "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly",
  );
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");

  const env = getServerEnv();
  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set({
    name: "pos_gcal_oauth",
    value: JSON.stringify({ state, codeVerifier, redirectUri }),
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    path: "/api/v1/calendar/auth/callback",
    maxAge: 600,
  });
  return res;
}
