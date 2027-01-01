import type { MetadataRoute } from "next";
import { TOOLS_LIST, getToolPath } from "@/lib/tools-config";
import { CATEGORY_SEO, SITE_URL } from "@/lib/seo";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();

  const homeRoute: MetadataRoute.Sitemap = [
    {
      url: SITE_URL,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1.0,
    },
  ];

  const categoryRoutes: MetadataRoute.Sitemap = Object.values(CATEGORY_SEO).map(
    (cat) => ({
      url: `${SITE_URL}/${cat.slug}`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.9,
    })
  );

  const toolRoutes: MetadataRoute.Sitemap = TOOLS_LIST.map((tool) => ({
    url: `${SITE_URL}${getToolPath(tool.category, tool.slug)}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: tool.isNew ? 0.9 : 0.85,
  }));

  const legalRoutes: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/privacy`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: `${SITE_URL}/terms`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.3,
    },
  ];

  return [...homeRoute, ...categoryRoutes, ...toolRoutes, ...legalRoutes];
}
