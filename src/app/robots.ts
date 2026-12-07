import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://flywidus.com";
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/flights/", "/destinations/", "/airlines/", "/blog/", "/legal/"],
        disallow: ["/api/", "/admin/", "/dashboard/", "/book/", "/flights/search", "/login"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}

