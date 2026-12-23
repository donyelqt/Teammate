import type { NextRequest } from "next/server";

import { redirectHomeToFirstBoard, updateSession } from "./lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  const { response, supabase, claims } = await updateSession(request);

  const homeRedirect = await redirectHomeToFirstBoard(request, supabase, claims);
  return homeRedirect ?? response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
