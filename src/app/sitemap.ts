import type { MetadataRoute } from "next";
import { SeoService } from "@/services/seo.service";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://flywidus.com";
  const pages = await SeoService.listPublishedPages();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, changeFrequency: "daily", priority: 1.0 },
    { url: `${baseUrl}/legal/privacy`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${baseUrl}/legal/terms`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${baseUrl}/legal/refund-policy`, changeFrequency: "monthly", priority: 0.4 },
  ];

  const dynamicRoutes: MetadataRoute.Sitemap = pages.map((p) => {
    const prefix =
      p.pageType === "ROUTE"
        ? "flights"
        : p.pageType === "DESTINATION"
        ? "destinations"
        : p.pageType === "AIRLINE"
        ? "airlines"
        : "blog";
    return {
      url: `${baseUrl}/${prefix}/${p.slug}`,
      lastModified: p.updatedAt,
      changeFrequency: p.pageType === "ROUTE" ? "daily" : "weekly",
      priority: p.pageType === "ROUTE" ? 0.85 : 0.75,
    };
  });

  return [...staticRoutes, ...dynamicRoutes];
}

