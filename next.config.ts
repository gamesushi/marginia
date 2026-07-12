import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The middleware (src/proxy.ts) runs on every request. Next.js caps the
  // request body it forwards to ~10MB by default, truncating larger bodies
  // and breaking multipart uploads (e.g. /api/documents/upload >10MB would
  // fail with "Failed to parse body as FormData"). Raise the cap so large
  // ebook/PDF uploads pass through intact. Bounded by Supabase Storage's own
  // per-file limit (default 50MB on the anon key) — raise both if needed.
  experimental: {
    middlewareClientMaxBodySize: '100mb',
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

