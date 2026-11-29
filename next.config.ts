import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep GramJS strictly on the Node.js server runtime and prevent client bundling
  serverExternalPackages: ["telegram"],
  poweredByHeader: false,
};

export default nextConfig;
