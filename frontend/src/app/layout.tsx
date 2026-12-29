import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "CSE Equity Research Desk — Autonomous 10-Agent Terminal",
  description:
    "Open-source 10-agent Colombo Stock Exchange equity research desk with AST-guarded Python sandbox, historical-graph-trained trajectory simulator, and zero-hallucination math verification.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} dark`}>
      <body className="min-h-screen bg-[#070B14] font-sans text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
