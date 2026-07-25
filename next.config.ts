import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The proxy (src/proxy.ts) runs on every request. Next.js caps the
  // request body it forwards to ~10MB by default, truncating larger bodies
  // and breaking multipart uploads (e.g. /api/documents/upload >10MB would
  // fail with "Failed to parse body as FormData"). Raise the cap so large
  // ebook/PDF uploads pass through intact. Bounded by Supabase Storage's own
  // per-file limit (default 50MB on the anon key) — raise both if needed.
  experimental: {
    proxyClientMaxBodySize: '100mb',
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
      },
      {
        protocol: 'https',
        hostname: '*.supabase.in',
      },
    ],
  },
  turbopack: {},
  // Allow the dev server to be reached from the Mac's LAN IP (e.g. when testing
  // on a phone via http://192.168.43.237:3000). Without this, Next.js 16 blocks
  // cross-origin access to dev-only resources like /_next/webpack-hmr, breaking
  // HMR on the phone. Update the IP if the Mac's LAN address changes (DHCP).
  allowedDevOrigins: ['192.168.43.237', '127.0.0.1', 'localhost'],
  // Dev-only: force the browser to re-fetch CSS on every request. Turbopack's
  // HMR only refreshes JS bundles; globals.css changes (color tokens, etc.)
  // often need a hard refresh because the browser reuses the cached file.
  // Sending `no-store` makes Chrome always validate, so colour changes show
  // up on the next ordinary reload — no DevTools dance required.
  async headers() {
    return [
      {
        source: '/:path*\\.css',
        headers: [
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
    ];
  },
  webpack: (config, { isServer }) => {
    // epub.js uses xmldom which needs special handling
    if (isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
      };
    }
    return config;
  },
};

export default nextConfig;

