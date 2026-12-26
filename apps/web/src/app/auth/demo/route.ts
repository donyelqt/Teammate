import { type NextRequest, NextResponse } from "next/server";

import { readDemoCredentials } from "@/lib/auth/demoCredentials";
import { safeNextPath } from "@/lib/auth/safeNextPath";
import { createClient } from "@/lib/supabase/server";

function noStore(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function redirectToSignIn(origin: string, next: string, reason: string): NextResponse {
  const target = new URL("/sign-in", origin);
  target.searchParams.set("next", next);
  target.searchParams.set("error", reason);
  return noStore(NextResponse.redirect(target, 303));
}

async function readNext(request: NextRequest): Promise<string> {
  try {
    const form = await request.formData();
    const value = form.get("next");
    return safeNextPath(typeof value === "string" ? value : null);
  } catch {
    return "/";
  }
}

export async function POST(request: NextRequest) {
  const { origin } = request.nextUrl;
  const requestOrigin = request.headers.get("origin");

  if (requestOrigin !== origin) {
    return noStore(new NextResponse("Forbidden", { status: 403 }));
  }

  const next = await readNext(request);
  const credentials = readDemoCredentials();

  if (!credentials) {
    return redirectToSignIn(origin, next, "demo_unavailable");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(credentials);

  if (error) {
    return redirectToSignIn(origin, next, "demo_failed");
  }

  return noStore(NextResponse.redirect(new URL(next, origin), 303));
}
