import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Analytics } from "@vercel/analytics/next";
import SiteHeader from "../components/SiteHeader";
import "./globals.css";
import "./site.css";

export const metadata: Metadata = {
  title: { default: "MeetMidway", template: "%s · MeetMidway" },
  description: "Find a meeting spot that is fair to everyone in the group.",
};

export const viewport: Viewport = {
  themeColor: "#07080d",
  colorScheme: "dark",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,200..800&family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@500;700&display=swap"
        />
      </head>
      <body>
        <SiteHeader />
        {children}
        <Analytics />
      </body>
    </html>
  );
}