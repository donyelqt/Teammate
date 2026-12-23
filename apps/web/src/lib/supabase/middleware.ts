import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { isBoardId } from "@teammate/shared";

import { readPublicEnvSafe } from "../env";

export type SessionClaims = NonNullable<
  Awaited<ReturnType<SupabaseClient["auth"]["getClaims"]>>["data"]
>;

export interface SessionUpdate {
  readonly response: NextResponse;
  readonly supabase: SupabaseClient;
  readonly claims: SessionClaims | null;
}

export async function updateSession(request: NextRequest): Promise<SessionUpdate> {
  const { supabaseUrl, supabaseAnonKey } = readPublicEnvSafe();

  const response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });

        for (const [key, value] of Object.entries(headers)) {
          response.headers.set(key, value);
        }
      },
    },
  });

  const { data: claims } = await supabase.auth.getClaims();

  return { response, supabase, claims: claims ?? null };
}

export function redirectToSignIn(request: NextRequest): NextResponse {
  const signInUrl = new URL("/sign-in", request.url);
  signInUrl.searchParams.set("next", request.nextUrl.pathname);

  const redirect = NextResponse.redirect(signInUrl);
  redirect.headers.set("Cache-Control", "no-store");
  return redirect;
}

export function firstBoardPath(rows: readonly unknown[]): string | null {
  const first = rows[0];
  if (typeof first !== "object" || first === null || !("id" in first)) {
    return null;
  }
  return isBoardId(first.id) ? `/board/${first.id}` : null;
}

/* A signed-in visitor asking for / goes to their first board instead of
   the landing page: the app is the product to them now. Everyone else
   passes through untouched, and a member with no board yet still lands
   on the landing page (from where they can start one). The board query
   runs only for a valid session at /, never for anonymous traffic. RLS
   limits the rows to boards in workspaces the user belongs to. The claims
   come from updateSession so the token is verified once per request. */
export async function redirectHomeToFirstBoard(
  request: NextRequest,
  supabase: SupabaseClient,
  claims: SessionClaims | null,
): Promise<NextResponse | null> {
  if (request.nextUrl.pathname !== "/") return null;
  if (!claims) return null;

  const { data, error } = await supabase
    .from("boards")
    .select("id")
    .order("position", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(1);

  if (error || !data) return null;

  const path = firstBoardPath(data);
  if (!path) return null;

  const redirect = NextResponse.redirect(new URL(path, request.url));
  redirect.headers.set("Cache-Control", "no-store");
  return redirect;
}
