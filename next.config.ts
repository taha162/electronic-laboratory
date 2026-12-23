import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  // the offline copy is renewed as soon as there is a new version of the lab
  headers: async () => [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, max-age=0, must-revalidate" }] }],
};

export default nextConfig;
