import type { Metadata } from "next";
import { Suspense } from "react";
import { Inter, Manrope, Geist_Mono } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { AuthProvider } from "@/components/AuthProvider";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "cyrillic"],
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin", "cyrillic"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "sloperKAraoke — Умная онлайн-караоке студия с AI-оценкой вокала",
  description:
    "sloperKAraoke: пой любимые песни соло или в пати 1–8 человек, загружай свои треки и получай объективную AI-оценку вокала.",
  other: {
    "page-type": "software",
    "site-kind": "software",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ru"
      data-type="software"
      className={`${inter.variable} ${manrope.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#09090F] text-white selection:bg-[#8B5CF6]/40 selection:text-white">
        <AuthProvider>
          <Suspense fallback={<div className="h-16 border-b border-white/10 bg-[#09090F]" />}>
            <Navbar />
          </Suspense>
          <main className="flex-1">
            <Suspense fallback={<div className="min-h-screen bg-[#09090F]" />}>
              {children}
            </Suspense>
          </main>
          <Footer />
        </AuthProvider>
      </body>
    </html>
  );
}
