import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Readex_Pro } from "next/font/google";
import "./globals.css";

const readex = Readex_Pro({ subsets: ["arabic", "latin"], weight: ["300", "400", "500", "600", "700"], variable: "--font-readex" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-plex-mono" });

export const metadata: Metadata = {
  title: "مختبر الدوائر الإلكترونية | Electronic Circuits Lab",
  description: "Interactive 2D replica of the University of Mosul electronic circuits laboratory with KL-21001 trainer, FNIRSI oscilloscope and a real circuit simulator.",
};

// the bench has its own pan / zoom; the page itself stays put (no browser zoom on the bars)
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, themeColor: "#1a2023" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={`${readex.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
