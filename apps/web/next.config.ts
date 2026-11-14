import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  eslint: {
    ignoreDuringBuilds: true,
  },
  // Prefer modern output; keep builds deterministic for production.
  reactStrictMode: true,
  // Tree-shake heavy icon/package imports when present.
  experimental: {
    optimizePackageImports: ["sonner"],
  },
  // Avoid accidental source map bloat in prod client bundles
  productionBrowserSourceMaps: false,
  poweredByHeader: false,
};

export default nextConfig;
