import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Readex_Pro } from "next/font/google";
import { THEME_SCRIPT } from "@/ui/themeScript";
import "./globals.css";
import "./pages.css";
import "./story.css";
import "./glass.css";

const readex = Readex_Pro({ subsets: ["arabic", "latin"], variable: "--font-readex", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-plex-mono" });

export const metadata: Metadata = {
  title: "مختبر الدوائر الإلكترونية | Electronic Circuits Lab",
  description: "Interactive 2D replica of an electronic circuits laboratory bench with KL-21001 trainer, FNIRSI oscilloscope and a real circuit simulator.",
  applicationName: "ElecLab",
  appleWebApp: { capable: true, title: "ElecLab", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

// the bench has its own pan / zoom; the page itself stays put (no browser zoom on the bars)
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, themeColor: "#efeeec" };

/**
 * The page is drawn before its program arrives. If a file of it cannot be fetched, or nothing has
 * started after 20 s, this says so; it needs nothing that could be missing.
 */
const SLOW_SCRIPT = `(function(){function s(){var e=document.getElementById("lab-slow");if(e&&!window.__lab&&!document.querySelector("[data-lost]"))e.hidden=false}addEventListener("error",function(e){if(e.target&&e.target.tagName==="SCRIPT")s()},true);setTimeout(s,20000)})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // the script sets the theme before the first paint, which the server cannot know
    <html lang="ar" dir="rtl" className={`${readex.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT + ";" + SLOW_SCRIPT }} />
      </head>
      <body>
        {children}
        <div id="lab-slow" hidden role="alert">
          <p>لم يكتمل تحميل المختبر. تحقق من الاتصال بالإنترنت ثم أعد المحاولة.</p>
          <p lang="en" dir="ltr">
            The lab has not finished loading. Check the internet connection, then try again.
          </p>
          <a href="/">إعادة المحاولة · Try again</a>
        </div>
        <noscript>
          <div className="lab-note">
            <p>يحتاج المختبر إلى JavaScript ليحاكي الدوائر. فعّله في إعدادات المتصفح.</p>
            <p lang="en" dir="ltr">
              The lab needs JavaScript to simulate circuits. Turn it on in the browser's settings.
            </p>
          </div>
        </noscript>
      </body>
    </html>
  );
}
