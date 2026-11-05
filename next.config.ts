import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    transitionIndicator: true,
    // Keep page-data workers low so Windows builds do not OOM.
    cpus: 2,
  },
};

export default nextConfig;
