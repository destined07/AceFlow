import type { Metadata } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";

import { SiteHeader } from "@/components/site-header";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "AceFlow — Plan, Visualise, and Ace",
    template: "%s · AceFlow",
  },
  description:
    "AceFlow turns a syllabus into a prerequisite-aware concept graph, then teaches against evidence of mastery — not completion.",
  icons: { icon: "/aceflow-mark.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <SiteHeader />
        {children}
      </body>
    </html>
  );
}
