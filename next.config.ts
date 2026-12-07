import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["pdfkit", "pino", "pg", "bcryptjs", "bullmq", "ioredis"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "assets.duffel.com" },
      { protocol: "https", hostname: "pics.avs.io" },
      { protocol: "https", hostname: "cdn.flywidus.com" },
    ],
  },
  async redirects() {
    return [
      {
        source: "/IBEHome.aspx",
        destination: "/",
        permanent: true,
      },
      {
        source: "/ibehome.aspx",
        destination: "/",
        permanent: true,
      },
      {
        source: "/Default.aspx",
        destination: "/",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;

