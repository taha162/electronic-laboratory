import type { MetadataRoute } from "next";

/** "Add to Home Screen": the lab opens in a window of its own */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "مختبر الدوائر الإلكترونية · Electronic Circuits Laboratory",
    short_name: "ElecLab",
    description: "طاولة مختبر الدوائر الإلكترونية: توصّل الدوائر وتقيسها كما في القاعة. The electronic circuits bench: wire the circuits and measure them as in the lab.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    lang: "ar",
    dir: "rtl",
    background_color: "#efeeec",
    theme_color: "#efeeec",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
