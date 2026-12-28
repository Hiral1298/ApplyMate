import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Docker image runs the small standalone server (docs/deployment.md).
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  // Playwright builds into a separate folder so it never touches the dev server's files.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  // Next 16 blocks dev scripts for any host but localhost: opening the app at
  // 127.0.0.1:3001 left every page stuck on "Finding jobs…" (issue I-034).
  allowedDevOrigins: ['127.0.0.1'],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
