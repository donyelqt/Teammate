import type { ReactNode } from "react";
import type { Viewport } from "next";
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

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fffbeb" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0a09" },
  ],
};

import WorkspaceSwitcherClient from "@/components/workspace/WorkspaceSwitcherClient";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={spaceGrotesk.variable}>
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <WorkspaceSwitcherClient />
        {children}
      </body>
    </html>
  );
}