import type { ReactNode } from "react";

import WorkspaceSwitcherClient from "@/components/workspace/WorkspaceSwitcherClient";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <WorkspaceSwitcherClient />
      {children}
    </>
  );
}