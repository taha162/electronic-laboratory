import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // a second build beside the first, for the tests with a backend
  distDir: process.env.LAB_DIST || ".next",
  devIndicators: false,
  // the offline copy is renewed as soon as there is a new version of the lab
  headers: async () => [
    // no other site may put the lab in a frame and catch clicks meant for it; links tell nobody where they were
    { source: "/:path*", headers: [{ key: "X-Frame-Options", value: "DENY" }, { key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }] },
    { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, max-age=0, must-revalidate" }] },
  ],
};

export default nextConfig;
