import type { Metadata } from "next";
import { Archivo, Spline_Sans_Mono } from "next/font/google";
import "./globals.css";

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
});

const splineMono = Spline_Sans_Mono({
  subsets: ["latin"],
  variable: "--font-spline-mono",
});

export const metadata: Metadata = {
  title: "CSE Research Desk",
  description:
    "Ten agents research a Colombo Stock Exchange company, and every figure in the memo is checked against its source.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${archivo.variable} ${splineMono.variable}`}>
      <body className="min-h-dvh font-sans text-sm antialiased">{children}</body>
    </html>
  );
}
