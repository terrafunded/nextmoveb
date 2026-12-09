import type { NextConfig } from "next";

// Every page reads the session cookie, so the app renders per request.
// Cache Components and partial prefetching stay off on purpose.
const nextConfig: NextConfig = {
  poweredByHeader: false,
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
