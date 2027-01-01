import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, CheckCircle } from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { OG_IMAGE_URL, SITE_NAME, SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  title: `Terms of Service — ${SITE_NAME}`,
  description:
    "Simple terms of service for Mene Tools — free, client-side browser utilities for PDFs, images, video, AI metadata removal, and developer workflows.",
  alternates: {
    canonical: `${SITE_URL}/terms`,
  },
  openGraph: {
    title: `Terms of Service — ${SITE_NAME}`,
    description:
      "Terms of service for Mene Tools free client-side browser utilities.",
    url: `${SITE_URL}/terms`,
    siteName: SITE_NAME,
    type: "website",
    images: [{ url: OG_IMAGE_URL, width: 1200, height: 630, alt: SITE_NAME }],
  },
};

export default function TermsPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main id="main-content" tabIndex={-1} className="w-full max-w-3xl mx-auto px-6 py-14 sm:py-20 flex-1">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors mb-8"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>All tools</span>
        </Link>

        <div className="space-y-3 border-b border-zinc-200 dark:border-zinc-800 pb-8 mb-10">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-300">
            <CheckCircle className="w-3.5 h-3.5 text-amber-500" />
            <span>Free Browser-Native Utilities</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-semibold tracking-tight text-zinc-950 dark:text-white">
            Terms of service
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Last updated: January 1, 2027 • Free client-side web utilities.
          </p>
        </div>

        <div className="space-y-10">
          <section className="border-l-2 border-amber-500 pl-5 space-y-2">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              1. Agreement to Terms
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              By using Mene Tools (tools.mene.app), you agree to these Terms of Service. If you do not agree, please discontinue use of the site.
            </p>
          </section>

          <section className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-5 space-y-2">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              2. Free Client-Side Utilities
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              All PDF, image, video, metadata, and developer utilities are provided free of charge and execute locally in your browser. Outputs are provided as-is; please inspect and verify downloaded files before critical use.
            </p>
          </section>

          <section className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-5 space-y-2">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              3. Responsible Use
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              You are responsible for ensuring you have the legal rights to process, convert, or strip metadata from any files you load into the browser utilities.
            </p>
          </section>

          <section className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-5 space-y-2">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              4. Disclaimer of Liability
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Mene Tools and its contributors are not liable for any direct or indirect damages, data loss, or business interruptions arising from use of these client-side utilities.
            </p>
          </section>

          <section className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-5 space-y-2">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              5. Updates
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              We may revise these terms periodically. Continued use of Mene Tools indicates acceptance of any updated terms.
            </p>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
