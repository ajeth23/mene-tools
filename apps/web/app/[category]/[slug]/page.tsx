import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { TOOLS_LIST, findToolByCategoryAndSlug, getToolPath } from "@/lib/tools-config";
import { buildToolJsonLd, OG_IMAGE_URL, SITE_NAME, SITE_URL } from "@/lib/seo";
import ToolPageClient from "../ToolPageClient";

interface PageProps {
  params: Promise<{
    category: string;
    slug: string;
  }>;
}

export async function generateStaticParams() {
  const paramsList: Array<{ category: string; slug: string }> = [];

  TOOLS_LIST.forEach((tool) => {
    const categoryLower = tool.category.toLowerCase();

    // Canonical short slug
    let shortSlug = tool.slug;
    if (categoryLower === "pdf") {
      if (tool.slug === "merge-pdf") shortSlug = "merge";
      else if (tool.slug === "split-pdf") shortSlug = "split";
      else if (tool.slug === "compress-pdf") shortSlug = "compress";
      else if (tool.slug === "pdf-to-image") shortSlug = "to-image";
      else if (tool.slug === "image-to-pdf") shortSlug = "image-to-pdf";
    } else if (categoryLower === "images") {
      if (tool.slug === "image-metadata-remover") shortSlug = "metadata-remover";
      else if (tool.slug === "image-compressor") shortSlug = "compressor";
      else if (tool.slug === "image-converter") shortSlug = "converter";
      else if (tool.slug === "svg-optimizer") shortSlug = "svg-optimizer";
    }

    paramsList.push({
      category: categoryLower,
      slug: shortSlug,
    });

    if (tool.slug === "image-to-pdf") {
      paramsList.push({
        category: categoryLower,
        slug: "from-image",
      });
    }
    if (tool.slug === "video-metadata-remover") {
      paramsList.push(
        { category: categoryLower, slug: "metadata-remover" },
        { category: categoryLower, slug: "ai-metadata-remover" }
      );
    }

    if (shortSlug !== tool.slug) {
      paramsList.push({
        category: categoryLower,
        slug: tool.slug,
      });
    }
  });

  return paramsList;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const resolvedParams = await params;
  const tool = findToolByCategoryAndSlug(resolvedParams.category, resolvedParams.slug);

  if (!tool) {
    return {
      title: `Tool Not Found — ${SITE_NAME}`,
    };
  }

  const title = tool.seoTitle || `${tool.name} | ${SITE_NAME}`;
  const rawDesc = tool.seoDesc || tool.description;
  // Keep meta description crisp (<= 160 chars) so search engines don't truncate mid-sentence
  const description =
    rawDesc.length > 158
      ? `${rawDesc.slice(0, 155).trimEnd()}…`
      : rawDesc.length < 115
      ? `${rawDesc} 100% private, client-side in your browser.`
      : rawDesc;

  const canonicalPath = getToolPath(tool.category, tool.slug);
  const currentPath = `/${resolvedParams.category.toLowerCase()}/${resolvedParams.slug.toLowerCase()}`;
  const isAlias = currentPath !== canonicalPath;
  const canonicalUrl = `${SITE_URL}${canonicalPath}`;

  const keywords = Array.from(
    new Set([
      tool.name,
      `${tool.name} online`,
      `free ${tool.name.toLowerCase()}`,
      `${tool.category.toLowerCase()} tools`,
      "client-side",
      "private browser tool",
      "no upload",
      ...(tool.keywords || []),
    ])
  );

  return {
    title,
    description,
    keywords,
    openGraph: {
      title,
      description,
      type: "website",
      url: canonicalUrl,
      siteName: SITE_NAME,
      images: [
        {
          url: OG_IMAGE_URL,
          width: 1200,
          height: 630,
          alt: `${tool.name} — ${SITE_NAME}`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [OG_IMAGE_URL],
    },
    alternates: {
      canonical: canonicalUrl,
    },
    robots: isAlias
      ? { index: false, follow: true }
      : { index: true, follow: true },
  };
}

export default async function ToolSubPage({ params }: PageProps) {
  const resolvedParams = await params;
  const tool = findToolByCategoryAndSlug(resolvedParams.category, resolvedParams.slug);

  if (!tool) {
    notFound();
  }

  const canonicalPath = getToolPath(tool.category, tool.slug);
  const canonicalUrl = `${SITE_URL}${canonicalPath}`;
  const jsonLd = buildToolJsonLd(tool, canonicalUrl);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <ToolPageClient slug={tool.slug} />
    </>
  );
}
