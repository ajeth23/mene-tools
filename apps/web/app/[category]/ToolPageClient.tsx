"use client";

import { useEffect, useState, useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import dynamic from "next/dynamic";
import {
  Star,
  ChevronLeft,
  ChevronRight,
  Check,
  Share,
  ChevronDown,
} from "lucide-react";
import { TOOLS_LIST, getToolPath } from "@/lib/tools-config";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ToolIcon from "@/components/ToolIcon";

// Custom elegant fallback loader for tools as they load in-browser
const LoadingTool = () => (
  <div className="w-full min-h-[400px] flex flex-col items-center justify-center py-12 bg-white dark:bg-zinc-950 rounded-2xl border border-slate-100 dark:border-zinc-900/60 shadow-sm">
    <div className="w-8 h-8 rounded-full border-2 border-slate-100 dark:border-zinc-800 border-t-amber-500 animate-spin" />
    <span className="text-xs text-slate-400 dark:text-zinc-500 mt-3 font-mono font-medium">Getting your tool ready…</span>
  </div>
);

// Dynamic lazy loading of all fully built modules to optimize bundle size and speed
const MergePDF = dynamic(() => import("@/components/tools/MergePDF"), { ssr: false, loading: LoadingTool });
const SplitPDF = dynamic(() => import("@/components/tools/SplitPDF"), { ssr: false, loading: LoadingTool });
const CompressPDF = dynamic(() => import("@/components/tools/CompressPDF"), { ssr: false, loading: LoadingTool });
const PDFToImage = dynamic(() => import("@/components/tools/PDFToImage"), { ssr: false, loading: LoadingTool });
const ImageToPDF = dynamic(() => import("@/components/tools/ImageToPDF"), { ssr: false, loading: LoadingTool });
const ImageMetadataRemover = dynamic(() => import("@/components/tools/ImageMetadataRemover"), { ssr: false, loading: LoadingTool });
const ImageCompressor = dynamic(() => import("@/components/tools/ImageCompressor"), { ssr: false, loading: LoadingTool });
const ImageConverter = dynamic(() => import("@/components/tools/ImageConverter"), { ssr: false, loading: LoadingTool });
const BackgroundRemover = dynamic(() => import("@/components/tools/BackgroundRemover"), { ssr: false, loading: LoadingTool });
const SVGMinifier = dynamic(() => import("@/components/tools/SVGMinifier"), { ssr: false, loading: LoadingTool });
const JSONFormatter = dynamic(() => import("@/components/tools/JSONFormatter"), { ssr: false, loading: LoadingTool });
const JWTDecoder = dynamic(() => import("@/components/tools/JWTDecoder"), { ssr: false, loading: LoadingTool });
const UUIDGenerator = dynamic(() => import("@/components/tools/UUIDGenerator"), { ssr: false, loading: LoadingTool });
const Base64Tool = dynamic(() => import("@/components/tools/Base64Tool"), { ssr: false, loading: LoadingTool });
const RegexTester = dynamic(() => import("@/components/tools/RegexTester"), { ssr: false, loading: LoadingTool });
const QRGenerator = dynamic(() => import("@/components/tools/QRGenerator"), { ssr: false, loading: LoadingTool });
const PasswordGenerator = dynamic(() => import("@/components/tools/PasswordGenerator"), { ssr: false, loading: LoadingTool });
const MarkdownPreviewer = dynamic(() => import("@/components/tools/MarkdownPreviewer"), { ssr: false, loading: LoadingTool });
const WordCounter = dynamic(() => import("@/components/tools/WordCounter"), { ssr: false, loading: LoadingTool });
const DiffChecker = dynamic(() => import("@/components/tools/DiffChecker"), { ssr: false, loading: LoadingTool });
const VideoTranscriber = dynamic(() => import("@/components/tools/VideoTranscriber"), { ssr: false, loading: LoadingTool });
const AudioTranscriber = dynamic(() => import("@/components/tools/AudioTranscriber"), { ssr: false, loading: LoadingTool });
const VideoToAudio = dynamic(() => import("@/components/tools/VideoToAudio"), { ssr: false, loading: LoadingTool });
const AudioCompressor = dynamic(() => import("@/components/tools/AudioCompressor"), { ssr: false, loading: LoadingTool });
const VideoMetadataRemover = dynamic(() => import("@/components/tools/VideoMetadataRemover"), { ssr: false, loading: LoadingTool });
const VoiceRecorder = dynamic(() => import("@/components/tools/VoiceRecorder"), { ssr: false, loading: LoadingTool });
const ScreenRecorder = dynamic(() => import("@/components/tools/ScreenRecorder"), { ssr: false, loading: LoadingTool });
const AudioCutter = dynamic(() => import("@/components/tools/AudioCutter"), { ssr: false, loading: LoadingTool });
const VideoToGIF = dynamic(() => import("@/components/tools/VideoToGIF"), { ssr: false, loading: LoadingTool });

interface ToolPageClientProps {
  slug: string;
}

export default function ToolPageClient({ slug }: ToolPageClientProps) {
  const tool = useMemo(() => {
    return TOOLS_LIST.find((t) => t.slug === slug);
  }, [slug]);

  if (!tool) {
    notFound();
  }

  const isFavorite = useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener("storage", onStoreChange);
      return () => window.removeEventListener("storage", onStoreChange);
    },
    () => {
      try {
        const storedFavs = localStorage.getItem("mene_favorites");
        if (storedFavs) {
          const parsed = JSON.parse(storedFavs) as string[];
          return Array.isArray(parsed) && parsed.includes(slug);
        }
      } catch {}
      return false;
    },
    () => false
  );
  const [copiedLink, setCopiedLink] = useState(false);

  // Sync recents on mount / slug change
  useEffect(() => {
    const storedRecents = localStorage.getItem("mene_recents");
    let recents: string[] = [];
    if (storedRecents) {
      try {
        recents = JSON.parse(storedRecents) as string[];
      } catch {}
    }
    recents = [slug, ...recents.filter((r) => r !== slug)].slice(0, 5);
    try {
      localStorage.setItem("mene_recents", JSON.stringify(recents));
    } catch {}
    window.dispatchEvent(new Event("storage"));
  }, [slug]);

  const toggleFavorite = () => {
    const storedFavs = localStorage.getItem("mene_favorites");
    let favs: string[] = [];
    if (storedFavs) {
      try {
        favs = JSON.parse(storedFavs) as string[];
      } catch {}
    }

    const nextFavs = favs.includes(slug)
      ? favs.filter((f) => f !== slug)
      : [...favs, slug];

    try {
      localStorage.setItem("mene_favorites", JSON.stringify(nextFavs));
    } catch {}
    window.dispatchEvent(new Event("storage"));
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  // Render correct module conditionally matching the registry slug
  const renderToolComponent = () => {
    switch (tool.slug) {
      case "merge-pdf":
        return <MergePDF />;
      case "split-pdf":
        return <SplitPDF />;
      case "compress-pdf":
        return <CompressPDF />;
      case "pdf-to-image":
        return <PDFToImage />;
      case "image-to-pdf":
        return <ImageToPDF />;
      case "image-metadata-remover":
        return <ImageMetadataRemover />;
      case "image-compressor":
        return <ImageCompressor />;
      case "image-converter":
        return <ImageConverter />;
      case "background-remover":
        return <BackgroundRemover />;
      case "svg-optimizer":
        return <SVGMinifier />;
      case "json-formatter":
        return <JSONFormatter />;
      case "jwt-decoder":
        return <JWTDecoder />;
      case "uuid-generator":
        return <UUIDGenerator />;
      case "base64-encoder":
        return <Base64Tool />;
      case "regex-tester":
        return <RegexTester />;
      case "qr-generator":
        return <QRGenerator />;
      case "password-generator":
        return <PasswordGenerator />;
      case "markdown-preview":
        return <MarkdownPreviewer />;
      case "word-counter":
        return <WordCounter />;
      case "diff-checker":
        return <DiffChecker />;
      case "video-transcriber":
        return <VideoTranscriber />;
      case "audio-transcriber":
        return <AudioTranscriber />;
      case "video-to-audio":
        return <VideoToAudio />;
      case "audio-compressor":
        return <AudioCompressor />;
      case "video-metadata-remover":
        return <VideoMetadataRemover />;
      case "voice-recorder":
        return <VoiceRecorder />;
      case "screen-recorder":
        return <ScreenRecorder />;
      case "audio-cutter":
        return <AudioCutter />;
      case "video-to-gif":
        return <VideoToGIF />;
      default:
        return (
          <div className="py-12 text-center text-xs font-mono text-zinc-400">
            This workspace utility is currently under compilation.
          </div>
        );
    }
  };

  // Filter related tools lists
  const relatedTools = TOOLS_LIST.filter((t) => tool.relatedSlugs.includes(t.slug));

  return (
    <div className="tool-page min-h-screen flex flex-col justify-between">
      <div>
        <Header />

        <main className="tool-page-content" id="main-content" tabIndex={-1}>
          {/* iOS-style Minimal Top Action Bar */}
          <nav aria-label="Breadcrumb" className="flex items-center justify-between gap-3 mb-5">
            <Link
              href={`/${tool.category.toLowerCase()}`}
              className="inline-flex items-center gap-1 text-sm font-medium text-orange-600 dark:text-orange-400 hover:opacity-80 transition-opacity -ml-1.5 py-1.5 px-1.5 rounded-lg"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>{tool.category}</span>
            </Link>

            <div className="flex items-center gap-2">
              <button
                type="button"
                className={`ios-circle-btn ${isFavorite ? "is-favorite" : ""}`}
                onClick={toggleFavorite}
                aria-pressed={isFavorite}
                aria-label={isFavorite ? "Remove from saved" : "Save tool"}
                title={isFavorite ? "Saved" : "Save tool"}
              >
                <Star size={16} className={isFavorite ? "fill-current" : ""} />
              </button>
              <button
                type="button"
                className="ios-circle-btn"
                onClick={handleCopyLink}
                aria-label={copiedLink ? "Link copied" : "Copy link"}
                title={copiedLink ? "Link copied" : "Share link"}
              >
                {copiedLink ? (
                  <Check size={16} className="text-emerald-500" />
                ) : (
                  <Share size={15} />
                )}
              </button>
            </div>
          </nav>

          {/* Calm, Minimal Tool Title */}
          <header className="tool-page-header">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1>{tool.name}</h1>
              {tool.isNew && <span className="new-badge">New</span>}
            </div>
            <p>{tool.description}</p>
          </header>

          {/* Elevated iOS Sheet Tool Canvas */}
          <div className="tool-canvas">
            {renderToolComponent()}
          </div>

          {/* Compact iOS Grouped Disclosure Sheet (Steps + FAQs, crawlable in HTML) */}
          <section className="mt-8 space-y-6" aria-label="Guide and questions">
            <div className="ios-group-card">
              <details className="group">
                <summary className="list-none px-4 sm:px-5 min-h-[48px] flex items-center justify-between text-sm font-medium text-zinc-900 dark:text-zinc-100 cursor-pointer">
                  <span>How it works</span>
                  <ChevronDown className="w-4 h-4 text-zinc-400 transition-transform group-open:rotate-180" />
                </summary>
                <ol className="px-4 sm:px-5 pb-4 pt-1 space-y-2.5 border-t border-zinc-100 dark:border-zinc-900">
                  {tool.howItWorks.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      <span className="font-mono text-xs font-semibold text-orange-500 pt-0.5 shrink-0">
                        {idx + 1}.
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </details>

              {tool.faqs.map((faq, index) => (
                <details key={index} className="group">
                  <summary className="list-none px-4 sm:px-5 min-h-[48px] py-3 flex items-center justify-between gap-3 text-sm font-medium text-zinc-900 dark:text-zinc-100 cursor-pointer">
                    <span>{faq.question}</span>
                    <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0 transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="px-4 sm:px-5 pb-4 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>

            {/* iOS Grouped Recommendations Sheet */}
            {relatedTools.length > 0 && (
              <div className="space-y-2.5">
                <div className="px-1 flex items-center justify-between">
                  <h2 className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Recommended for you
                  </h2>
                  <Link
                    href={`/${tool.category.toLowerCase()}`}
                    className="text-xs font-medium text-orange-600 dark:text-orange-400 hover:opacity-80 transition-opacity"
                  >
                    All {tool.category}
                  </Link>
                </div>
                <div className="ios-group-card">
                  {relatedTools.map((rel) => (
                    <Link
                      key={rel.id}
                      href={getToolPath(rel.category, rel.slug)}
                      className="group flex items-center gap-3.5 px-4 sm:px-5 py-3.5 hover:bg-zinc-50/80 dark:hover:bg-zinc-900/50 transition-colors"
                    >
                      <span className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 group-hover:bg-orange-500/10 group-hover:text-orange-500 flex items-center justify-center shrink-0 transition-colors">
                        <ToolIcon name={rel.iconName} size={18} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors truncate">
                            {rel.name}
                          </span>
                          {rel.isNew && <span className="new-badge">New</span>}
                        </span>
                        <span className="block text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                          {rel.description}
                        </span>
                      </span>
                      <ChevronRight
                        size={16}
                        className="text-zinc-300 dark:text-zinc-700 group-hover:text-orange-500 group-hover:translate-x-0.5 transition-all shrink-0"
                      />
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </section>
        </main>
      </div>

      <Footer />
    </div>
  );
}
