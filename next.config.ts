import type { NextConfig } from "next";

function buildContentSecurityPolicy(options: { isDev: boolean }): string {
  // Partial Prerendering (`cacheComponents: true`) and `next-themes` pre-paint theme script
  // require `'unsafe-inline'` for hydration/theme bootstrapping without per-request nonces.
  // `'unsafe-eval'` is restricted strictly to development (`NODE_ENV === "development"`).
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${options.isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];

  return directives.join("; ");
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  ...(process.env.NEXT_OUTPUT_STANDALONE === "true"
    ? { output: "standalone" as const }
    : {}),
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
  async headers() {
    const isDev = process.env.NODE_ENV === "development";
    const csp = buildContentSecurityPolicy({ isDev });

    const globalSecurityHeaders = [
      { key: "Content-Security-Policy", value: csp },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      { key: "X-DNS-Prefetch-Control", value: "off" },
    ];

    const noStoreHeaders = [
      { key: "Cache-Control", value: "private, no-store" },
      { key: "Pragma", value: "no-cache" },
      { key: "Vary", value: "Cookie" },
    ];

    return [
      {
        source: "/(.*)",
        headers: globalSecurityHeaders,
      },
      {
        source: "/api/(.*)",
        headers: noStoreHeaders,
      },
      {
        source: "/(login|forgot-password|reset-password)",
        headers: noStoreHeaders,
      },
    ];
  },
};

export default nextConfig;
