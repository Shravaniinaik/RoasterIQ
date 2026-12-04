import type { Metadata } from "next";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "RosterIQ — Intelligent Workforce & Business Continuity",
  description:
    "Enterprise workforce scheduling, deterministic monthly roster generation, coverage validation, conflict resolution, and what-if continuity simulation.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-[#FAF9F6] text-[#1E2421]">{children}</body>
    </html>
  );
}
