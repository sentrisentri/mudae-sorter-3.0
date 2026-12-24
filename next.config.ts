import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.CAPACITOR_EXPORT === '1' ? { output: 'export' as const } : {}),
};

export default nextConfig;
