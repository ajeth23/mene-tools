import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, ShieldCheck } from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ToolIcon from "@/components/ToolIcon";
import { TOOLS_LIST, getToolPath } from "@/lib/tools-config";
import {
  CATEGORY_SEO,
  OG_IMAGE_URL,
  SITE_NAME,
  SITE_URL,
  buildCategoryJsonLd,
  getCategorySeo,
} from "@/lib/seo";

interface PageProps {
  params: Promise<{
    category: string;
  }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { category } = await params;

  // 1. Real crawlable Category Hub Page (/pdf, /images, /developers, /productivity, /media)
  const catSeo = getCategorySeo(category);
  if (catSeo) {
    const canonicalUrl = `${SITE_URL}/${catSeo.slug}`;
    return {
      title: catSeo.seoTitle,
      description: catSeo.seoDesc,
      keywords: catSeo.keywords,
      alternates: {
        canonical: canonicalUrl,
      },
      openGraph: {
        title: catSeo.seoTitle,
        description: catSeo.seoDesc,
        url: canonicalUrl,
        siteName: SITE_NAME,
        type: "website",
        images: [
          {
            url: OG_IMAGE_URL,
            width: 1200,
            height: 630,
            alt: `${catSeo.heading} — ${SITE_NAME}`,
          },
        ],
      },
      twitter: {
        card: "summary_large_image",
        title: catSeo.seoTitle,
        description: catSeo.seoDesc,
        images: [OG_IMAGE_URL],
      },
      robots: {
        index: true,
        follow: true,
      },
    };
  }

  // 2. Legacy flat tool slug redirect (/merge-pdf -> /pdf/merge)
  const tool = TOOLS_LIST.find((t) => t.slug === category);
  if (!tool) {
    return {
      title: `Not Found — ${SITE_NAME}`,
    };
  }

  const canonicalUrl = `${SITE_URL}${getToolPath(tool.category, tool.slug)}`;
  return {
    title: tool.seoTitle || `${tool.name} | ${SITE_NAME}`,
    description: tool.seoDesc || tool.description,
    alternates: {
      canonical: canonicalUrl,
    },
    robots: {
      index: false,
      follow: true,
    },
  };
}

// Statically generate both the 5 category hub routes and legacy flat redirect slugs
export async function generateStaticParams() {
  const categoryParams = Object.keys(CATEGORY_SEO).map((slug) => ({
    category: slug,
  }));
  const legacyToolParams = TOOLS_LIST.map((tool) => ({
    category: tool.slug,
  }));
  return [...categoryParams, ...legacyToolParams];
}

export default async function CategoryOrRedirectPage({ params }: PageProps) {
  const { category } = await params;

  // 1. Render dedicated SEO Category Hub Page
  const catSeo = getCategorySeo(category);
  if (catSeo) {
    const categoryTools = TOOLS_LIST.filter((t) => t.category === catSeo.key).sort(
      (a, b) => Number(Boolean(b.isNew)) - Number(Boolean(a.isNew))
    );
    const otherCategories = Object.values(CATEGORY_SEO).filter(
      (c) => c.slug !== catSeo.slug
    );
    const jsonLd = buildCategoryJsonLd(catSeo, categoryTools);

    return (
      <>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <div className="min-h-screen flex flex-col">
          <Header />
          <main className="home-main" id="main-content" tabIndex={-1}>
            <div className="mb-6">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>All tools</span>
              </Link>
            </div>

            <section className="home-hero">
              <h1>
                {catSeo.heading}
                <span className="hero-accent">.</span>
              </h1>
              <p>{catSeo.intro}</p>
            </section>

            <section aria-label={catSeo.heading}>
              <div className="tools-header">
                <h2>Available utilities</h2>
                <span className="result-count">
                  {categoryTools.length}{" "}
                  {categoryTools.length === 1 ? "tool" : "tools"}
                </span>
              </div>

              <div className="tools-grid">
                {categoryTools.map((tool) => (
                  <Link
                    key={tool.slug}
                    className={`tool-card ${tool.isNew ? "is-new" : ""}`}
                    href={getToolPath(tool.category, tool.slug)}
                  >
                    <div className="tool-card-top">
                      <span className="tool-card-icon">
                        <ToolIcon name={tool.iconName} size={20} />
                      </span>
                      <div className="tool-card-top-right">
                        {tool.isNew && <span className="new-badge">New</span>}
                        <ArrowRight className="card-arrow" size={17} strokeWidth={1.7} />
                      </div>
                    </div>

                    <h3>{tool.name}</h3>
                    <p>{tool.description}</p>

                    <div className="tool-card-footer">
                      <span className="card-category">{tool.category}</span>
                      <span className="card-action">Open tool</span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>

            <section className="mt-12 pt-8 border-t border-zinc-200 dark:border-zinc-800/80 space-y-4">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Explore other categories
              </h2>
              <div className="flex flex-wrap gap-2.5">
                {otherCategories.map((other) => (
                  <Link
                    key={other.slug}
                    href={`/${other.slug}`}
                    className="secondary-button"
                  >
                    {other.heading}
                    <ArrowRight size={14} />
                  </Link>
                ))}
              </div>
            </section>

            <div className="home-privacy-strip">
              <div className="home-privacy-left">
                <ShieldCheck size={18} strokeWidth={1.7} />
                <span>
                  <strong>100% browser-native.</strong> Every tool in {catSeo.heading} processes your files locally with zero server uploads.
                </span>
              </div>
              <Link href="/privacy">
                Privacy promise <ArrowRight size={14} />
              </Link>
            </div>
          </main>
          <Footer />
        </div>
      </>
    );
  }

  // 2. Legacy flat tool slug redirect
  const tool = TOOLS_LIST.find((t) => t.slug === category);
  if (!tool) {
    notFound();
  }

  redirect(getToolPath(tool.category, tool.slug));
}
