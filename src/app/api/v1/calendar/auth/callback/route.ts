import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getCurrentSession } from "@/server/auth/sessions";
import { saveGoogleConnection } from "@/server/modules/calendar-service";
import { jsonError } from "@/server/security/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getCurrentSession();
  if (!session) return jsonError(401, "UNAUTHORIZED", "Authentication is required.");

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieStore = await cookies();
  const raw = cookieStore.get("pos_gcal_oauth")?.value;
  if (!raw || !code || !state) {
    return jsonError(400, "OAUTH_STATE_MISSING", "Missing OAuth callback state or code.");
  }

  let parsedState: { state: string; codeVerifier: string; redirectUri: string };
  try {
    parsedState = JSON.parse(raw) as typeof parsedState;
  } catch {
    return jsonError(400, "OAUTH_STATE_INVALID", "Invalid OAuth state cookie.");
  }

  if (parsedState.state !== state) {
    return jsonError(403, "OAUTH_CSRF_MISMATCH", "OAuth state mismatch.");
  }

  const clientId = process.env.GOOGLE_CLIENT_ID ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET ?? "";
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: parsedState.redirectUri,
      grant_type: "authorization_code",
      code_verifier: parsedState.codeVerifier,
    }),
  });

  if (!tokenRes.ok) {
    return jsonError(502, "OAUTH_TOKEN_EXCHANGE_FAILED", "Failed to exchange Google authorization code.");
  }

  const tokens = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope?: string;
  };

  await saveGoogleConnection({
    userId: session.userId,
    googleEmail: null,
    tokens: {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token ?? "",
      expiresAtMs: Date.now() + tokens.expires_in * 1000,
    },
    scopeGranted: tokens.scope ?? "calendar",
  });

  const redirectRes = NextResponse.redirect(new URL("/library?calendar=connected", url.origin));
  redirectRes.cookies.delete("pos_gcal_oauth");
  return redirectRes;
}
