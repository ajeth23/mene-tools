import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { OG_IMAGE_URL, SITE_NAME, SITE_URL } from "@/lib/seo";

export const metadata: Metadata = {
  title: `Privacy Policy — ${SITE_NAME}`,
  description:
    "Mene Tools runs 100% locally inside your browser. Zero file uploads, no accounts, no tracking cookies, and no third-party data transmissions.",
  alternates: {
    canonical: `${SITE_URL}/privacy`,
  },
  openGraph: {
    title: `Privacy Policy — ${SITE_NAME}`,
    description:
      "Your files never leave your device. Learn how Mene Tools executes 100% locally in your browser.",
    url: `${SITE_URL}/privacy`,
    siteName: SITE_NAME,
    type: "website",
    images: [{ url: OG_IMAGE_URL, width: 1200, height: 630, alt: SITE_NAME }],
  },
};

export default function PrivacyPage() {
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
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-xs font-medium text-amber-700 dark:text-amber-300">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>100% In-Browser Processing</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-semibold tracking-tight text-zinc-950 dark:text-white">
            Privacy policy
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Last updated: January 1, 2027 • Your files never leave your device.
          </p>
        </div>

        <div className="space-y-10">
          <section className="border-l-2 border-amber-500 pl-5 space-y-2">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              1. Local In-Browser Processing Guarantee
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Mene Tools is built as a strictly client-side utility suite.{" "}
              <strong className="text-zinc-900 dark:text-zinc-200 font-semibold">
                We do not collect, transmit, upload, or store any files, documents, images, videos, or text inputs you process.
              </strong>{" "}
              All metadata stripping, PDF manipulation, media conversion, and developer operations run locally inside your browser memory and clear when you close the tab.
            </p>
          </section>

          <section className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-5 space-y-2">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              2. No Accounts or Server Databases
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              We do not require accounts and do not operate backend storage databases for user files. Because nothing is uploaded, there is no server-side copy of your work.
            </p>
          </section>

          <section className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-5 space-y-2">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              3. Zero Third-Party Data Transmissions
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Utilities execute within your local browser sandbox without sending your documents, media files, or text payloads to external APIs or cloud analytics pipelines.
            </p>
          </section>

          <section className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-5 space-y-2">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              4. Local Preferences Storage
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              We use browser <code className="px-1.5 py-0.5 bg-zinc-100 dark:bg-zinc-900 rounded text-xs font-mono">localStorage</code> solely to remember your theme choice, saved tools, and recent shortcuts on your device. No tracking cookies or ad pixels are used.
            </p>
          </section>

          <section className="border-l-2 border-zinc-200 dark:border-zinc-800 pl-5 space-y-2">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              5. Contact
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Questions about privacy? Reach us at{" "}
              <a href="mailto:contact@mene.app" className="text-amber-600 dark:text-amber-400 hover:underline font-medium">
                contact@mene.app
              </a>
              .
            </p>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
