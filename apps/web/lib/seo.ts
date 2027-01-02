import { TOOLS_LIST, ToolMetadata, getToolPath } from "@/lib/tools-config";

export const SITE_URL = "https://tools.mene.app";
export const SITE_NAME = "Mene Tools";
export const OG_IMAGE_URL = `${SITE_URL}/og-image.png`;

export interface CategorySeoInfo {
  key: ToolMetadata["category"];
  slug: string;
  label: string;
  heading: string;
  seoTitle: string;
  seoDesc: string;
  intro: string;
  keywords: string[];
}

export const CATEGORY_SEO: Record<string, CategorySeoInfo> = {
  pdf: {
    key: "PDF",
    slug: "pdf",
    label: "PDF",
    heading: "PDF tools",
    seoTitle: "Free Private PDF Tools Online — Merge, Split, Compress & Convert | Mene Tools",
    seoDesc:
      "Merge, split, compress, and convert PDFs to or from images 100% locally in your browser. Zero uploads, no watermarks, and no account required.",
    intro:
      "Combine, split, compress, and convert PDF documents entirely inside your browser memory without uploading sensitive files to external servers.",
    keywords: [
      "free PDF tools",
      "private PDF merger",
      "split PDF online",
      "compress PDF client-side",
      "PDF to image",
      "image to PDF",
      "offline PDF utilities",
    ],
  },
  images: {
    key: "Images",
    slug: "images",
    label: "Images",
    heading: "Image tools",
    seoTitle: "Free Private Image Tools Online — Metadata Remover, Compress, Convert & SVG | Mene Tools",
    seoDesc:
      "Strip AI prompts, EXIF, GPS & C2PA metadata from images, compress JPG/PNG/WebP, convert formats with transparency, remove backgrounds, and optimize SVGs locally.",
    intro:
      "Clean embedded AI & EXIF metadata, compress, convert, isolate subjects, and minify graphics locally using browser-native Canvas and WebAssembly.",
    keywords: [
      "image metadata remover",
      "remove EXIF and C2PA from image",
      "free image compressor",
      "image format converter",
      "local AI background remover",
      "SVG optimizer",
      "client-side image tools",
    ],
  },
  developers: {
    key: "Developers",
    slug: "developers",
    label: "Developers",
    heading: "Developer tools",
    seoTitle: "Free Private Developer Tools Online — JSON, JWT, Regex, Base64 & UUID | Mene Tools",
    seoDesc:
      "Format JSON, decode JWT tokens, test regular expressions, encode Base64, and generate RFC 4122 UUIDs locally with zero network transmission.",
    intro:
      "Inspect tokens, validate JSON, test regexes, and encode payloads safely offline so secrets and production data never touch a server.",
    keywords: [
      "online JSON formatter",
      "JWT decoder offline",
      "regex tester",
      "Base64 encoder decoder",
      "UUID v4 generator",
      "private developer utilities",
    ],
  },
  productivity: {
    key: "Productivity",
    slug: "productivity",
    label: "Productivity",
    heading: "Productivity tools",
    seoTitle: "Free Private Productivity Tools — QR Generator, Password, Markdown & Diff | Mene Tools",
    seoDesc:
      "Create PNG/SVG QR codes, generate cryptographic passwords, preview Markdown, count words, and compare text diffs locally in your browser.",
    intro:
      "Clean, distraction-free utilities for everyday writing, security, code comparison, and QR generation — instant and zero sign-up.",
    keywords: [
      "free QR code generator SVG",
      "cryptographic password generator",
      "live Markdown preview",
      "word counter",
      "text diff checker",
      "private productivity tools",
    ],
  },
  media: {
    key: "Media",
    slug: "media",
    label: "Media",
    heading: "Media & video tools",
    seoTitle: "Free Private Video & Audio Tools — Transcriber, Compressor & Metadata Remover | Mene Tools",
    seoDesc:
      "Transcribe video & audio locally with Whisper, extract compact MP3/WAV from videos, compress audio up to 95%, strip MP4/MOV/WebM metadata, and record voice or screen.",
    intro:
      "Transcribe video or audio locally with Whisper, extract and compress MP3/WAV audio, clean embedded AI & container metadata, record voice or screens, and trim tracks 100% locally.",
    keywords: [
      "local video transcriber",
      "local audio transcriber",
      "video to audio converter",
      "audio compressor online",
      "compress mp3 locally",
      "mp4 to mp3 browser",
      "whisper speech to text browser",
      "video metadata remover",
      "MP4 metadata stripper",
      "remove C2PA from video",
      "browser voice recorder",
      "screen recorder no watermark",
      "audio cutter WAV",
    ],
  },
};

export function getCategorySeo(categorySlug: string): CategorySeoInfo | undefined {
  return CATEGORY_SEO[categorySlug.toLowerCase()];
}

export function getApplicationCategory(category: ToolMetadata["category"]): string {
  switch (category) {
    case "Developers":
      return "DeveloperApplication";
    case "Images":
    case "Media":
      return "MultimediaApplication";
    case "PDF":
    case "Productivity":
    default:
      return "UtilitiesApplication";
  }
}

export function buildWebsiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: SITE_NAME,
        url: SITE_URL,
        logo: {
          "@type": "ImageObject",
          url: `${SITE_URL}/mene_tools_circle.png`,
          width: 512,
          height: 512,
        },
        sameAs: ["https://mene.app"],
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: SITE_URL,
        name: SITE_NAME,
        description:
          "Fast, private, browser-native utilities for PDFs, images, video, AI metadata removal, and code. Zero uploads, no accounts.",
        publisher: { "@id": `${SITE_URL}/#organization` },
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${SITE_URL}/?q={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "ItemList",
        "@id": `${SITE_URL}/#tools`,
        name: "Mene Tools Browser Utilities",
        numberOfItems: TOOLS_LIST.length,
        itemListElement: TOOLS_LIST.map((tool, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: tool.name,
          description: tool.description,
          url: `${SITE_URL}${getToolPath(tool.category, tool.slug)}`,
        })),
      },
    ],
  };
}

export function buildCategoryJsonLd(cat: CategorySeoInfo, tools: ToolMetadata[]) {
  const categoryUrl = `${SITE_URL}/${cat.slug}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${categoryUrl}#webpage`,
        url: categoryUrl,
        name: cat.seoTitle,
        description: cat.seoDesc,
        isPartOf: { "@id": `${SITE_URL}/#website` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Home",
            item: SITE_URL,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: cat.heading,
            item: categoryUrl,
          },
        ],
      },
      {
        "@type": "ItemList",
        name: cat.heading,
        numberOfItems: tools.length,
        itemListElement: tools.map((tool, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: tool.name,
          description: tool.description,
          url: `${SITE_URL}${getToolPath(tool.category, tool.slug)}`,
        })),
      },
    ],
  };
}

export function buildToolJsonLd(tool: ToolMetadata, canonicalUrl: string) {
  const catSlug = tool.category.toLowerCase();
  const catInfo = CATEGORY_SEO[catSlug];

  const graph: Record<string, unknown>[] = [
    {
      "@type": "WebApplication",
      "@id": `${canonicalUrl}#app`,
      name: tool.name,
      alternateName: tool.seoTitle,
      description: tool.seoDesc || tool.description,
      url: canonicalUrl,
      applicationCategory: getApplicationCategory(tool.category),
      operatingSystem: "Any",
      browserRequirements: "Requires JavaScript. Processes files 100% locally in browser.",
      isAccessibleForFree: true,
      featureList: tool.benefits,
      image: OG_IMAGE_URL,
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
      },
      publisher: {
        "@type": "Organization",
        name: SITE_NAME,
        url: SITE_URL,
      },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Home",
          item: SITE_URL,
        },
        {
          "@type": "ListItem",
          position: 2,
          name: catInfo?.heading || tool.category,
          item: `${SITE_URL}/${catSlug}`,
        },
        {
          "@type": "ListItem",
          position: 3,
          name: tool.name,
          item: canonicalUrl,
        },
      ],
    },
  ];

  if (tool.howItWorks?.length) {
    graph.push({
      "@type": "HowTo",
      name: `How to use ${tool.name}`,
      description: tool.description,
      step: tool.howItWorks.map((text, idx) => ({
        "@type": "HowToStep",
        position: idx + 1,
        text,
      })),
    });
  }

  if (tool.faqs?.length) {
    graph.push({
      "@type": "FAQPage",
      mainEntity: tool.faqs.map((faq) => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: faq.answer,
        },
      })),
    });
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}
