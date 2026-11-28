import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Retrofit IRR Checker",
  description: "20-year business case for heat pump, PV and battery retrofits, reconciled against an Excel reference model.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col" suppressHydrationWarning>
        <header className="border-b border-line bg-card print:hidden">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-6">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span aria-hidden className="inline-block size-2.5 rounded-full bg-accent" />
              Retrofit IRR Checker
            </Link>
            <nav className="flex gap-5 text-sm text-ink-2">
              <Link href="/" className="hover:text-ink">
                Scenarios
              </Link>
              <Link href="/scenarios/new" className="hover:text-ink">
                New scenario
              </Link>
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8">{children}</main>
      </body>
    </html>
  );
}
