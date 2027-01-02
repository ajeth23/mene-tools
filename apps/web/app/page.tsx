import type { Metadata } from "next";
import HomeClient from "@/components/HomeClient";
import { buildWebsiteJsonLd, OG_IMAGE_URL, SITE_NAME, SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Mene Tools — Free Private Browser Utilities for PDFs, Images, Video & Code",
  description:
    "29 fast, browser-native utilities for PDFs, images, video & audio transcription, audio compression, video-to-MP3 conversion, AI metadata removal, and developer workflows. 100% client-side with zero uploads.",
  alternates: {
    canonical: SITE_URL,
  },
  openGraph: {
    title: "Mene Tools — Private Everyday Browser Utilities",
    description:
      "Fast, browser-native utilities for PDFs, images, video, AI metadata removal, and code. Zero uploads — everything runs locally on your device.",
    url: SITE_URL,
    siteName: SITE_NAME,
    type: "website",
    images: [
      {
        url: OG_IMAGE_URL,
        width: 1200,
        height: 630,
        alt: "Mene Tools — Private everyday browser utilities",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Mene Tools — Private Everyday Browser Utilities",
    description:
      "29 free browser-native utilities for PDFs, images, video & audio transcription, audio compression, AI metadata removal & code. Zero uploads.",
    images: [OG_IMAGE_URL],
  },
};

export default function HomePage() {
  const jsonLd = buildWebsiteJsonLd();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <HomeClient />
    </>
  );
}
