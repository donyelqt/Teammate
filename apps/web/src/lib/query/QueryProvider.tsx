"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

/**
 * App-wide server-state cache. Board, workspace, and member data come from the
 * FastAPI backend, so they belong in a cache keyed by resource rather than in
 * per-component useState. Sharing one QueryClient deduplicates identical
 * requests (e.g. the workspace list fetched by both the switcher and settings)
 * and gives every consumer one loading/error/refetch story.
 */
export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Data is refetched on focus/reconnect so a returning tab is fresh,
            // but a cached value is shown instantly rather than a spinner.
            refetchOnWindowFocus: true,
            refetchOnReconnect: true,
            staleTime: 30_000,
          },
        },
      }),
  );

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}