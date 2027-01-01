"use client";

import { useEffect, useState, useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import dynamic from "next/dynamic";
import {
  Star,
  ArrowLeft,
  ChevronRight,
  ShieldCheck,
  CheckCircle,
  HelpCircle,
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
          {/* Breadcrumb Navigation */}
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 mb-5">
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

          <div className="tool-page-heading">
            <div className="tool-page-icon"><ToolIcon name={tool.iconName} size={22} /></div>
            <div className="tool-page-title">
              <span className="eyebrow">
                {tool.category}
                {tool.isNew && <span className="new-badge">New</span>}
              </span>
              <h1>{tool.name}</h1>
              <p>{tool.description}</p>
            </div>
            <div className="tool-page-actions">
              <button className={`secondary-button ${isFavorite ? "is-favorite" : ""}`} onClick={toggleFavorite} aria-pressed={isFavorite}>
                <Star size={15} className={isFavorite ? "fill-current" : ""} />
                {isFavorite ? "Saved" : "Save"}
              </button>
              <button className="icon-button" onClick={handleCopyLink} aria-label={copiedLink ? "Link copied" : "Copy tool link"}>
                {copiedLink ? <CheckCircle size={17} className="text-emerald-500" /> : <LinkIcon size={17} />}
              </button>
            </div>
          </div>
          <div className="workspace-trust">
            <ShieldCheck size={15} />
            <span>Runs 100% locally in your browser</span>
            <span className="trust-divider" />
            <span>Free to use</span>
            <span className="trust-divider" />
            <span>No account needed</span>
          </div>

          {/* Interactive Feature Canvas Frame */}
          <div className="tool-canvas">
            {renderToolComponent()}
          </div>

          {/* Collateral informational grids: How it works & FAQs */}
          <div className="mt-14 grid grid-cols-1 lg:grid-cols-12 gap-10 border-t border-zinc-200 dark:border-zinc-800/80 pt-12">
            {/* Guide column */}
            <div className="lg:col-span-4 space-y-6">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  <ShieldCheck className="w-4 h-4 text-amber-500" />
                  <span>Quick start</span>
                </div>
                <h2 className="text-lg font-display font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                  How it works
                </h2>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Your files stay strictly on your device and are processed locally in your browser.
                </p>
              </div>

              <ol className="space-y-3.5 text-sm">
                {tool.howItWorks.map((step, idx) => (
                  <li key={idx} className="flex gap-3">
                    <span className="w-6 h-6 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center shrink-0 text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                      {idx + 1}
                    </span>
                    <span className="text-zinc-600 dark:text-zinc-300 leading-relaxed pt-0.5">
                      {step}
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            {/* FAQs Accordion column */}
            <div className="lg:col-span-8 space-y-5">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                <HelpCircle className="w-4 h-4 text-amber-500" />
                <span>Frequently asked questions</span>
              </div>

              <div className="space-y-2.5">
                {tool.faqs.map((faq, index) => (
                  <details
                    key={index}
                    open={index === 0}
                    className="group border border-zinc-200 dark:border-zinc-800/90 rounded-xl bg-white dark:bg-[#0a0a0b] overflow-hidden"
                  >
                    <summary className="list-none w-full text-left px-5 py-4 flex items-center justify-between text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer">
                      <span>{faq.question}</span>
                      <span className="text-zinc-400 text-base pl-3 shrink-0 select-none group-open:hidden">+</span>
                      <span className="text-zinc-400 text-base pl-3 shrink-0 select-none hidden group-open:inline">−</span>
                    </summary>
                    <div className="px-5 pb-4 text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
                      {faq.answer}
                    </div>
                  </details>
                ))}
              </div>
            </div>
          </div>

          {/* Related utilities navigation bar */}
          {relatedTools.length > 0 && (
            <div className="mt-14 border-t border-zinc-200 dark:border-zinc-800/80 pt-10 space-y-5">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Related tools
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {relatedTools.map((rel) => (
                  <Link
                    key={rel.id}
                    href={getToolPath(rel.category, rel.slug)}
                    className="border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#111114] p-5 rounded-xl hover:border-amber-500/60 transition-all"
                  >
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 font-medium flex items-center gap-2 mb-1.5">
                      {rel.category}
                      {rel.isNew && <span className="new-badge">New</span>}
                    </span>
                    <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                      {rel.name}
                    </h4>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2 mt-1.5 leading-relaxed">
                      {rel.description}
                    </p>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Shared Footer component */}
      <Footer />
    </div>
  );
}
