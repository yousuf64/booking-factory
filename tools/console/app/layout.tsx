import type { Metadata } from "next";
import Link from "next/link";
import { Archivo_Black, Space_Grotesk, Space_Mono } from "next/font/google";
import { Nav } from "@/components/nav";
import { RefreshControls, RefreshProvider } from "@/components/refresh";
import { SourceBadge } from "@/components/source-badge";
import "./globals.css";

const archivo = Archivo_Black({ weight: "400", subsets: ["latin"], variable: "--font-archivo" });
const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-grotesk" });
const mono = Space_Mono({ weight: ["400", "700"], subsets: ["latin"], variable: "--font-mono-face" });

export const metadata: Metadata = {
  title: "Factory console",
  description: "Read-only view of the agentic software factory",
};

// Visual theme: "toned" (default, neo-brutalism with the volume down), "brutal" (full strength)
// or "calm" (conventional). Set FACTORY_THEME in tools/console/.env.local and rebuild.
const THEMES = ["toned", "brutal", "calm"] as const;
const theme = THEMES.find((t) => t === process.env.FACTORY_THEME) ?? "toned";

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme={theme} className={`${archivo.variable} ${grotesk.variable} ${mono.variable}`}>
      <body>
        <RefreshProvider>
          <header className="header">
            <div className="wrap">
              <Link href="/" className="brand">
                <span className="brand-mark">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                    <path d="M3 21V10l6 4V10l6 4V4h6v17z" />
                  </svg>
                </span>
                <span className="brand-name">FACTORY</span>
              </Link>
              <SourceBadge />
              <div className="spacer" />
              <RefreshControls />
            </div>
          </header>
          <div className="wrap">
            <Nav />
            <main>{children}</main>
          </div>
        </RefreshProvider>
      </body>
    </html>
  );
}
