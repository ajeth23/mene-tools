"use client";

import { useEffect, useState, useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import dynamic from "next/dynamic";
import {
  Star,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  CheckCircle,
  Link as LinkIcon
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
        {/* Sticky Header */}
        <Header />

        {/* Workspace navigation area */}
        <div className="tool-page-content" id="main-content" tabIndex={-1}>
          {/* Breadcrumb */}
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 mb-4">
            <Link href="/" className="hover:text-zinc-900 dark:hover:text-zinc-100 flex items-center gap-1.5 font-medium transition-colors">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All tools</span>
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-zinc-300 dark:text-zinc-700" />
            <Link href={`/${tool.category.toLowerCase()}`} className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors">
              {tool.category}
            </Link>
            <ChevronRight className="w-3.5 h-3.5 text-zinc-300 dark:text-zinc-700" />
            <span className="text-zinc-900 dark:text-zinc-100 font-medium">{tool.name}</span>
          </nav>

          {/* Compact Header */}
          <div className="tool-page-heading">
            <div className="tool-page-icon"><ToolIcon name={tool.iconName} size={20} /></div>
            <div className="tool-page-title">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1>{tool.name}</h1>
                {tool.isNew && <span className="new-badge">New</span>}
              </div>
              <p>{tool.description}</p>
            </div>
            <div className="tool-page-actions">
              <button className={`secondary-button ${isFavorite ? "is-favorite" : ""}`} onClick={toggleFavorite} aria-pressed={isFavorite}>
                <Star size={14} className={isFavorite ? "fill-current" : ""} />
                {isFavorite ? "Saved" : "Save"}
              </button>
              <button className="icon-button" onClick={handleCopyLink} aria-label={copiedLink ? "Link copied" : "Copy tool link"}>
                {copiedLink ? <CheckCircle size={16} className="text-emerald-500" /> : <LinkIcon size={16} />}
              </button>
            </div>
          </div>

          {/* Interactive Tool Canvas */}
          <div className="tool-canvas">
            {renderToolComponent()}
          </div>

          {/* Minimal 3-Step Strip */}
          <section className="mt-12 pt-8 border-t border-zinc-200 dark:border-zinc-800/80" aria-label="How it works">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-5">
              How it works
            </h2>
            <ol className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {tool.howItWorks.map((step, idx) => (
                <li key={idx} className="flex items-start gap-3 text-sm">
                  <span className="text-xs font-mono font-semibold text-orange-500 pt-0.5 shrink-0">
                    0{idx + 1}
                  </span>
                  <span className="text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {step}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          {/* Compact Collapsible FAQs (all answers present in HTML for SEO) */}
          <section className="mt-10 pt-8 border-t border-zinc-200 dark:border-zinc-800/80" aria-label="Frequently asked questions">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-4">
              FAQ
            </h2>
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800/80 border-y border-zinc-200 dark:border-zinc-800/80">
              {tool.faqs.map((faq, index) => (
                <details key={index} className="group">
                  <summary className="list-none w-full text-left py-3.5 flex items-center justify-between text-sm font-medium text-zinc-900 dark:text-zinc-100 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer">
                    <span>{faq.question}</span>
                    <span className="text-zinc-400 text-base pl-3 shrink-0 select-none group-open:hidden">+</span>
                    <span className="text-zinc-400 text-base pl-3 shrink-0 select-none hidden group-open:inline">−</span>
                  </summary>
                  <p className="pb-4 text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed max-w-3xl">
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>
          </section>

          {/* Minimal Related Tools Row */}
          {relatedTools.length > 0 && (
            <section className="mt-10 pt-8 border-t border-zinc-200 dark:border-zinc-800/80" aria-label="Related tools">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-4">
                Related tools
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {relatedTools.map((rel) => (
                  <Link
                    key={rel.id}
                    href={getToolPath(rel.category, rel.slug)}
                    className="group flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0a0a0b] hover:border-zinc-900 dark:hover:border-zinc-400 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="text-zinc-900 dark:text-zinc-100 group-hover:text-orange-500 transition-colors shrink-0">
                        <ToolIcon name={rel.iconName} size={17} />
                      </span>
                      <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {rel.name}
                      </span>
                      {rel.isNew && <span className="new-badge">New</span>}
                    </span>
                    <ArrowRight size={15} className="text-zinc-400 group-hover:text-orange-500 group-hover:translate-x-0.5 transition-all shrink-0" />
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Shared Footer component */}
      <Footer />
    </div>
  );
}
