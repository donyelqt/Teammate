import type { ReactNode } from "react";

import WorkspaceSwitcherClient from "@/components/workspace/WorkspaceSwitcherClient";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] flex-col sm:flex-row">
      <WorkspaceSwitcherClient />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}