import type { ReactNode } from "react";
import { Space_Grotesk } from "next/font/google";

import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-space-grotesk",
});

export const metadata = {
  title: "Teammate",
  description: "Real-time collaborative kanban workspace",
};

import WorkspaceSwitcherClient from "@/components/workspace/WorkspaceSwitcherClient";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={spaceGrotesk.variable}>
      <body>
        <WorkspaceSwitcherClient />
        {children}
      </body>
    </html>
  );
}