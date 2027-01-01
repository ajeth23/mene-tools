"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  ShieldAlert,
  Upload,
  Download,
  RefreshCw,
  Trash2,
  Sparkles,
  FileImage,
  FileVideo,
  CheckCircle2,
  Lock,
  Sliders,
  Eye,
  AlertTriangle,
  Fingerprint,
  X,
  Info,
  Layers,
  ArrowRight,
} from "lucide-react";
import FeedbackWidget from "@/components/FeedbackWidget";
import {
  inspectMediaMetadata,
  cleanImageFile,
  cleanVideoFile,
  MetadataInspectionReport,
  CleanResult,
  MetadataFinding,
  ImageCleanOptions,
  VideoCleanOptions,
} from "@/lib/metadata-cleaner";

interface MetadataRemoverWorkspaceProps {
  mode: "image" | "video";
}

interface MediaQueueItem {
  id: string;
  file: File;
  previewUrl: string;
  inspecting: boolean;
  report: MetadataInspectionReport | null;
  cleaning: boolean;
  progress: number;
  progressStage: string;
  result: CleanResult | null;
  resultUrl: string | null;
  error: string;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

function shortHash(hash: string): string {
  if (!hash) return "—";
  return `${hash.slice(0, 10)}…${hash.slice(-8)}`;
}

function categoryBadgeStyle(category: MetadataFinding["category"]): string {
  switch (category) {
    case "ai":
      return "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900/60";
    case "privacy":
      return "bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-900/60";
    case "container":
      return "bg-zinc-100 dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700";
    case "color":
      return "bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-900/60";
  }
}

function categoryLabel(category: MetadataFinding["category"]): string {
  switch (category) {
    case "ai":
      return "AI / C2PA";
    case "privacy":
      return "Privacy / EXIF";
    case "container":
      return "Container";
    case "color":
      return "Color";
  }
}

export default function MetadataRemoverWorkspace({ mode }: MetadataRemoverWorkspaceProps) {
  const isVideoMode = mode === "video";
  const [items, setItems] = useState<MediaQueueItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [globalError, setGlobalError] = useState("");
  const [wrongMediaHint, setWrongMediaHint] = useState<"image" | "video" | null>(null);
  const [batchCleaning, setBatchCleaning] = useState(false);
  const [showAllTags, setShowAllTags] = useState(false);

  const [imageOptions, setImageOptions] = useState<ImageCleanOptions>({
    mode: "deep",
    outputFormat: "original",
    quality: 0.95,
    keepColorProfile: false,
    subtlePixelNormalize: true,
    neutralFilename: true,
  });

  const [videoOptions, setVideoOptions] = useState<VideoCleanOptions>({
    mode: "lossless",
    zeroTimestamps: true,
    preserveAudio: true,
    bitrateMbps: 5,
    subtlePixelNormalize: false,
    neutralFilename: true,
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const itemsRef = useRef<MediaQueueItem[]>([]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      for (const item of itemsRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
      }
    };
  }, []);

  const activeItem = items.find((i) => i.id === activeId) || items[0] || null;
  const cleanedItems = items.filter((i) => i.result !== null);

  const addFiles = useCallback(
    async (fileList: FileList | File[]) => {
      setGlobalError("");
      setWrongMediaHint(null);
      const incoming = Array.from(fileList);

      const isImageFile = (f: File) =>
        f.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(f.name);
      const isVideoFile = (f: File) =>
        f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name);

      const validFiles = incoming.filter((f) =>
        isVideoMode ? isVideoFile(f) : isImageFile(f)
      );

      if (validFiles.length === 0) {
        if (isVideoMode && incoming.some(isImageFile)) {
          setWrongMediaHint("image");
          setGlobalError(
            "You dropped an image file into Video Metadata Remover. Switch to Image Metadata Remover to clean images."
          );
        } else if (!isVideoMode && incoming.some(isVideoFile)) {
          setWrongMediaHint("video");
          setGlobalError(
            "You dropped a video file into Image Metadata Remover. Switch to Video Metadata Remover to clean videos."
          );
        } else {
          setGlobalError(
            isVideoMode
              ? "Please select valid video files (MP4, MOV, M4V, WebM, MKV)."
              : "Please select valid image files (JPG, PNG, WebP, GIF, BMP, AVIF)."
          );
        }
        return;
      }

      const created: MediaQueueItem[] = validFiles.map((file) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        inspecting: true,
        report: null,
        cleaning: false,
        progress: 0,
        progressStage: "",
        result: null,
        resultUrl: null,
        error: "",
      }));

      setItems((prev) => [...prev, ...created]);
      setActiveId((curr) => curr || created[0].id);

      await Promise.all(
        created.map(async (item) => {
          try {
            const report = await inspectMediaMetadata(item.file, item.file.name);
            setItems((prev) =>
              prev.map((entry) =>
                entry.id === item.id
                  ? { ...entry, inspecting: false, report }
                  : entry
              )
            );
            if (isVideoMode && report.format !== "MP4/MOV") {
              setVideoOptions((prev) => ({ ...prev, mode: "reencode" }));
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : "Failed to inspect file metadata.";
            setItems((prev) =>
              prev.map((entry) =>
                entry.id === item.id
                  ? { ...entry, inspecting: false, error: msg }
                  : entry
              )
            );
          }
        })
      );
    },
    [isVideoMode]
  );

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      addFiles(e.target.files);
      e.target.value = "";
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      addFiles(e.dataTransfer.files);
    }
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) {
        if (target.previewUrl) URL.revokeObjectURL(target.previewUrl);
        if (target.resultUrl) URL.revokeObjectURL(target.resultUrl);
      }
      const next = prev.filter((i) => i.id !== id);
      if (activeId === id) {
        setActiveId(next[0]?.id || null);
      }
      return next;
    });
  };

  const clearAll = () => {
    abortControllerRef.current?.abort();
    for (const item of items) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
    }
    setItems([]);
    setActiveId(null);
    setGlobalError("");
    setWrongMediaHint(null);
    setShowAllTags(false);
  };

  const cleanSingleItem = async (item: MediaQueueItem) => {
    setItems((prev) =>
      prev.map((entry) => {
        if (entry.id !== item.id) return entry;
        if (entry.resultUrl) URL.revokeObjectURL(entry.resultUrl);
        return {
          ...entry,
          cleaning: true,
          progress: 10,
          progressStage: isVideoMode
            ? "Initializing local video scrubber…"
            : "Rebuilding clean image…",
          error: "",
          result: null,
          resultUrl: null,
        };
      })
    );

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      let result: CleanResult;
      if (isVideoMode) {
        const effectiveVideoOpts: VideoCleanOptions =
          item.report?.format !== "MP4/MOV"
            ? { ...videoOptions, mode: "reencode" }
            : videoOptions;

        result = await cleanVideoFile(
          item.file,
          effectiveVideoOpts,
          (percent, stage) => {
            setItems((prev) =>
              prev.map((entry) =>
                entry.id === item.id
                  ? { ...entry, progress: percent, progressStage: stage }
                  : entry
              )
            );
          },
          controller.signal
        );
      } else {
        result = await cleanImageFile(item.file, imageOptions);
      }

      const resultUrl = URL.createObjectURL(result.blob);
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                cleaning: false,
                progress: 100,
                progressStage: "Verified Clean",
                result,
                resultUrl,
              }
            : entry
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to clean file.";
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === item.id
            ? { ...entry, cleaning: false, progress: 0, progressStage: "", error: msg }
            : entry
        )
      );
    }
  };

  const handleCleanAll = async () => {
    if (items.length === 0 || batchCleaning) return;
    setBatchCleaning(true);
    setGlobalError("");
    try {
      for (const item of items) {
        await cleanSingleItem(item);
      }
    } finally {
      setBatchCleaning(false);
    }
  };

  const handleCancelActive = () => {
    abortControllerRef.current?.abort();
  };

  const triggerDownload = (item: MediaQueueItem) => {
    if (!item.result || !item.resultUrl) return;
    const a = document.createElement("a");
    a.href = item.resultUrl;
    a.download = item.result.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadAll = () => {
    cleanedItems.forEach((item, idx) => {
      setTimeout(() => triggerDownload(item), idx * 180);
    });
  };

  const totalAiTags = items.reduce((sum, i) => sum + (i.report?.summary.aiCount || 0), 0);
  const totalPrivacyTags = items.reduce((sum, i) => sum + (i.report?.summary.privacyCount || 0), 0);
  const totalFindings = items.reduce((sum, i) => sum + (i.report?.findings.length || 0), 0);

  return (
    <div className="space-y-6 font-sans">
      {/* Mode Switcher Bar between Image Metadata Remover and Video Metadata Remover */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-zinc-800">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
          <Link
            href="/images/metadata-remover"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              !isVideoMode
                ? "bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white border border-zinc-200 dark:border-zinc-700"
                : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
            }`}
          >
            <FileImage className="w-3.5 h-3.5" />
            <span>Image Metadata</span>
          </Link>
          <Link
            href="/media/video-metadata-remover"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              isVideoMode
                ? "bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white border border-zinc-200 dark:border-zinc-700"
                : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
            }`}
          >
            <FileVideo className="w-3.5 h-3.5" />
            <span>Video Metadata</span>
          </Link>
        </div>

        <span className="text-xs text-zinc-500 dark:text-zinc-400">
          {isVideoMode
            ? "Supports MP4, MOV, M4V, WebM & MKV"
            : "Supports JPG, PNG, WebP, GIF, BMP & AVIF"}
        </span>
      </div>

      {/* Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-xl p-8 text-center transition-all relative ${
          isDragging
            ? "border-orange-500 bg-orange-50/40 dark:bg-orange-950/20"
            : "border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 hover:border-orange-500/70"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple={!isVideoMode}
          accept={
            isVideoMode
              ? "video/*,.mp4,.mov,.m4v,.webm,.mkv"
              : "image/*,.jpg,.jpeg,.png,.webp,.gif,.bmp,.avif"
          }
          onChange={handleFileInput}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          aria-label={
            isVideoMode
              ? "Upload videos to remove metadata"
              : "Upload images to remove metadata"
          }
        />
        <div className="max-w-xl mx-auto space-y-3">
          <div className="w-12 h-12 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-center mx-auto text-zinc-900 dark:text-zinc-100">
            <Upload className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {items.length > 0
                ? isVideoMode
                  ? "Drop another video to add to queue"
                  : "Drop more images to add to queue"
                : isVideoMode
                ? "Drop Video Files to Inspect & Strip Metadata"
                : "Drop Images to Inspect & Strip AI / EXIF Metadata"}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              {isVideoMode
                ? "Strips C2PA / JUMBF uuid boxes, XMP, QuickTime & iTunes tags (Sora, Runway, Kling, Apple GPS/device info), encoder strings, and mvhd/tkhd/mdhd timestamps locally."
                : "Strips AI generation prompts (ComfyUI, Stable Diffusion, Midjourney), C2PA Content Credentials, EXIF, GPS, XMP, IPTC, and PNG text chunks locally."}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
            {isVideoMode ? (
              <>
                <span className="px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-800">MP4 / MOV / M4V</span>
                <span className="px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-800">WebM / MKV</span>
                <span className="px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-800">Zero Upload</span>
              </>
            ) : (
              <>
                <span className="px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-800">JPG / PNG / WebP</span>
                <span className="px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-800">Batch Supported</span>
                <span className="px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-800">Zero Upload</span>
              </>
            )}
          </div>
        </div>
      </div>

      {globalError && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50 dark:bg-red-950/20 text-xs text-red-600 dark:text-red-400">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{globalError}</span>
          </span>
          {wrongMediaHint && (
            <Link
              href={
                wrongMediaHint === "video"
                  ? "/media/video-metadata-remover"
                  : "/images/metadata-remover"
              }
              className="inline-flex items-center gap-1 font-semibold underline"
            >
              Open {wrongMediaHint === "video" ? "Video" : "Image"} Metadata Remover
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      )}

      {items.length > 0 && (
        <div className="space-y-6">
          {/* Top Summary Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
              <p className="text-[11px] font-mono uppercase text-zinc-400">
                {isVideoMode ? "Queued Videos" : "Queued Images"}
              </p>
              <p className="text-lg font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
                {items.length}{" "}
                <span className="text-xs font-normal text-zinc-400">
                  ({cleanedItems.length} clean)
                </span>
              </p>
            </div>
            <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
              <p className="text-[11px] font-mono uppercase text-zinc-400">AI / C2PA Signals</p>
              <p
                className={`text-lg font-bold mt-0.5 ${
                  totalAiTags > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {totalAiTags}
              </p>
            </div>
            <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
              <p className="text-[11px] font-mono uppercase text-zinc-400">
                {isVideoMode ? "Device / GPS Tags" : "Privacy / EXIF / GPS"}
              </p>
              <p
                className={`text-lg font-bold mt-0.5 ${
                  totalPrivacyTags > 0
                    ? "text-orange-600 dark:text-orange-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {totalPrivacyTags}
              </p>
            </div>
            <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
              <p className="text-[11px] font-mono uppercase text-zinc-400">Total Detected Tags</p>
              <p className="text-lg font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
                {totalFindings}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Queue & Mode-Specific Cleaning Options */}
            <div className="lg:col-span-5 space-y-5">
              {/* Queue List */}
              <div className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                  <span className="text-xs font-mono font-semibold uppercase text-zinc-500 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-orange-500" />
                    {isVideoMode ? `Videos (${items.length})` : `Images (${items.length})`}
                  </span>
                  <button
                    type="button"
                    onClick={clearAll}
                    className="text-xs text-zinc-400 hover:text-red-500 transition-colors cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>

                <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-72 overflow-y-auto">
                  {items.map((item) => {
                    const isActive = activeItem?.id === item.id;
                    const aiCount = item.report?.summary.aiCount || 0;
                    const totalTags = item.report?.findings.length || 0;

                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          setActiveId(item.id);
                          setShowAllTags(false);
                        }}
                        className={`p-3 flex items-center gap-3 cursor-pointer transition-colors ${
                          isActive
                            ? "bg-orange-50/60 dark:bg-orange-950/20"
                            : "hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                        }`}
                      >
                        <div className="w-11 h-11 rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 shrink-0 flex items-center justify-center">
                          {!isVideoMode ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.resultUrl || item.previewUrl}
                              alt={item.file.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <FileVideo className="w-5 h-5 text-zinc-700 dark:text-zinc-300" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {item.result ? item.result.fileName : item.file.name}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400">
                              {item.report?.format || (isVideoMode ? "VIDEO" : "IMAGE")} •{" "}
                              {formatBytes(item.result ? item.result.blob.size : item.file.size)}
                            </span>

                            {item.inspecting ? (
                              <span className="text-[10px] font-mono text-zinc-400">Scanning…</span>
                            ) : item.cleaning ? (
                              <span className="text-[10px] font-mono text-orange-600 dark:text-orange-400 font-semibold">
                                Cleaning {item.progress}%
                              </span>
                            ) : item.result ? (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 font-semibold">
                                Verified Clean
                              </span>
                            ) : aiCount > 0 ? (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-semibold">
                                {aiCount} AI / C2PA
                              </span>
                            ) : totalTags > 0 ? (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 font-semibold">
                                {totalTags} tags
                              </span>
                            ) : (
                              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                                Clean
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {item.result && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerDownload(item);
                              }}
                              title="Download cleaned file"
                              className="p-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeItem(item.id);
                            }}
                            title="Remove file"
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-red-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Dedicated Image Options */}
              {!isVideoMode ? (
                <div className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 rounded-xl p-5 space-y-4">
                  <div className="flex items-center gap-2 text-xs font-mono font-semibold uppercase text-zinc-500">
                    <Sliders className="w-3.5 h-3.5 text-orange-500" />
                    <span>Image Cleaning Options</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setImageOptions((prev) => ({ ...prev, mode: "deep" }))}
                      className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                        imageOptions.mode === "deep"
                          ? "border-orange-500 bg-orange-50/50 dark:bg-orange-950/20"
                          : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">Deep Rebuild</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-700 dark:text-orange-300 font-semibold">
                          Best
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                        Fresh pixel buffer &amp; new container. Zero inherited metadata or C2PA.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setImageOptions((prev) => ({
                          ...prev,
                          mode: "lossless",
                          outputFormat: "original",
                          subtlePixelNormalize: false,
                        }))
                      }
                      className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                        imageOptions.mode === "lossless"
                          ? "border-orange-500 bg-orange-50/50 dark:bg-orange-950/20"
                          : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700"
                      }`}
                    >
                      <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 block">Lossless Strip</span>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                        Bit-exact pixels. Strips EXIF, XMP, PNG chunks &amp; C2PA directly.
                      </p>
                    </button>
                  </div>

                  {imageOptions.mode === "deep" && (
                    <div className="space-y-3 pt-1">
                      <div className="grid grid-cols-4 gap-1.5">
                        {(["original", "png", "jpeg", "webp"] as const).map((fmt) => (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() => setImageOptions((prev) => ({ ...prev, outputFormat: fmt }))}
                            className={`py-1.5 rounded-lg border text-xs font-medium uppercase transition-all cursor-pointer ${
                              imageOptions.outputFormat === fmt
                                ? "bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 border-transparent"
                                : "bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800"
                            }`}
                          >
                            {fmt === "original" ? "Auto" : fmt}
                          </button>
                        ))}
                      </div>

                      {imageOptions.outputFormat !== "png" && (
                        <div className="space-y-1.5">
                          <div className="flex justify-between text-xs font-mono">
                            <span className="text-zinc-500">Export quality</span>
                            <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                              {Math.round(imageOptions.quality * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={65}
                            max={100}
                            value={Math.round(imageOptions.quality * 100)}
                            onChange={(e) =>
                              setImageOptions((prev) => ({
                                ...prev,
                                quality: parseInt(e.target.value, 10) / 100,
                              }))
                            }
                            className="w-full accent-orange-600 h-1.5 bg-zinc-200 dark:bg-zinc-800 rounded-lg appearance-none cursor-pointer"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div className="space-y-2.5 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                    {imageOptions.mode === "deep" && (
                      <label className="flex items-start gap-2.5 text-xs cursor-pointer text-zinc-700 dark:text-zinc-300">
                        <input
                          type="checkbox"
                          checked={imageOptions.subtlePixelNormalize}
                          onChange={(e) =>
                            setImageOptions((prev) => ({ ...prev, subtlePixelNormalize: e.target.checked }))
                          }
                          className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 accent-orange-600 w-4 h-4 shrink-0"
                        />
                        <span>
                          <strong>Subtle pixel normalization (±1 LSB)</strong>
                          <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                            Visually identical; ensures a fresh binary &amp; pixel hash.
                          </span>
                        </span>
                      </label>
                    )}

                    {imageOptions.mode === "lossless" && (
                      <label className="flex items-start gap-2.5 text-xs cursor-pointer text-zinc-700 dark:text-zinc-300">
                        <input
                          type="checkbox"
                          checked={imageOptions.keepColorProfile}
                          onChange={(e) =>
                            setImageOptions((prev) => ({ ...prev, keepColorProfile: e.target.checked }))
                          }
                          className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 accent-orange-600 w-4 h-4 shrink-0"
                        />
                        <span>
                          <strong>Keep ICC color profile</strong>
                          <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                            Preserve Display P3 / sRGB gamut while stripping all metadata.
                          </span>
                        </span>
                      </label>
                    )}

                    <label className="flex items-start gap-2.5 text-xs cursor-pointer text-zinc-700 dark:text-zinc-300">
                      <input
                        type="checkbox"
                        checked={imageOptions.neutralFilename}
                        onChange={(e) =>
                          setImageOptions((prev) => ({ ...prev, neutralFilename: e.target.checked }))
                        }
                        className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 accent-orange-600 w-4 h-4 shrink-0"
                      />
                      <span>
                        <strong>Use neutral filename (e.g. IMG_4821)</strong>
                        <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                          Removes generator prefixes like ComfyUI_ or Midjourney_.
                        </span>
                      </span>
                    </label>
                  </div>
                </div>
              ) : (
                /* Dedicated Video Options */
                <div className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 rounded-xl p-5 space-y-4">
                  <div className="flex items-center gap-2 text-xs font-mono font-semibold uppercase text-zinc-500">
                    <Sliders className="w-3.5 h-3.5 text-orange-500" />
                    <span>Video Cleaning Options</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setVideoOptions((prev) => ({ ...prev, mode: "lossless" }))}
                      className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                        videoOptions.mode === "lossless"
                          ? "border-orange-500 bg-orange-50/50 dark:bg-orange-950/20"
                          : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">Fast Strip</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold">
                          Instant
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                        Zero quality loss for MP4/MOV. Scrubs udta, meta, C2PA uuid &amp; dates.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setVideoOptions((prev) => ({ ...prev, mode: "reencode" }))}
                      className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                        videoOptions.mode === "reencode"
                          ? "border-orange-500 bg-orange-50/50 dark:bg-orange-950/20"
                          : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700"
                      }`}
                    >
                      <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 block">Deep Re-encode</span>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                        Rebuilds frames &amp; audio into a fresh stream. Works on WebM/MKV/MP4.
                      </p>
                    </button>
                  </div>

                  {videoOptions.mode === "reencode" && (
                    <div className="space-y-1.5 pt-1">
                      <label className="text-xs font-mono text-zinc-500 block">Target Video Bitrate</label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[2.5, 5, 8].map((mbps) => (
                          <button
                            key={mbps}
                            type="button"
                            onClick={() => setVideoOptions((prev) => ({ ...prev, bitrateMbps: mbps }))}
                            className={`py-1.5 rounded-lg border text-xs font-mono transition-all cursor-pointer ${
                              videoOptions.bitrateMbps === mbps
                                ? "bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 border-transparent"
                                : "bg-zinc-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800"
                            }`}
                          >
                            {mbps} Mbps
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2.5 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                    <label className="flex items-start gap-2.5 text-xs cursor-pointer text-zinc-700 dark:text-zinc-300">
                      <input
                        type="checkbox"
                        checked={videoOptions.zeroTimestamps}
                        onChange={(e) =>
                          setVideoOptions((prev) => ({ ...prev, zeroTimestamps: e.target.checked }))
                        }
                        className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 accent-orange-600 w-4 h-4 shrink-0"
                      />
                      <span>
                        <strong>Zero creation &amp; modification timestamps</strong>
                        <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                          Clears mvhd, tkhd, and mdhd header dates.
                        </span>
                      </span>
                    </label>

                    {videoOptions.mode === "reencode" && (
                      <>
                        <label className="flex items-start gap-2.5 text-xs cursor-pointer text-zinc-700 dark:text-zinc-300">
                          <input
                            type="checkbox"
                            checked={videoOptions.preserveAudio}
                            onChange={(e) =>
                              setVideoOptions((prev) => ({ ...prev, preserveAudio: e.target.checked }))
                            }
                            className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 accent-orange-600 w-4 h-4 shrink-0"
                          />
                          <span>
                            <strong>Preserve audio track</strong>
                            <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                              Re-routes audio cleanly via local WebAudio stream.
                            </span>
                          </span>
                        </label>

                        <label className="flex items-start gap-2.5 text-xs cursor-pointer text-zinc-700 dark:text-zinc-300">
                          <input
                            type="checkbox"
                            checked={videoOptions.subtlePixelNormalize}
                            onChange={(e) =>
                              setVideoOptions((prev) => ({ ...prev, subtlePixelNormalize: e.target.checked }))
                            }
                            className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 accent-orange-600 w-4 h-4 shrink-0"
                          />
                          <span>
                            <strong>Subtle per-frame normalization</strong>
                            <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                              Adds imperceptible ±1 LSB dither to rebuilt frames.
                            </span>
                          </span>
                        </label>
                      </>
                    )}

                    <label className="flex items-start gap-2.5 text-xs cursor-pointer text-zinc-700 dark:text-zinc-300">
                      <input
                        type="checkbox"
                        checked={videoOptions.neutralFilename}
                        onChange={(e) =>
                          setVideoOptions((prev) => ({ ...prev, neutralFilename: e.target.checked }))
                        }
                        className="mt-0.5 rounded border-zinc-300 dark:border-zinc-700 accent-orange-600 w-4 h-4 shrink-0"
                      />
                      <span>
                        <strong>Use neutral filename (e.g. VID_4821)</strong>
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {/* Primary Actions */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleCleanAll}
                  disabled={batchCleaning || items.some((i) => i.inspecting)}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold transition-all disabled:opacity-50 cursor-pointer"
                >
                  {batchCleaning ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Cleaning locally…</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>
                        {items.length === 1
                          ? isVideoMode
                            ? "Strip Metadata & Clean Video"
                            : "Strip Metadata & Clean Image"
                          : `Clean All ${items.length} ${isVideoMode ? "Videos" : "Images"} Locally`}
                      </span>
                    </>
                  )}
                </button>

                {batchCleaning && isVideoMode && videoOptions.mode === "reencode" && (
                  <button
                    type="button"
                    onClick={handleCancelActive}
                    className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/20 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancel Video Re-encode
                  </button>
                )}

                {cleanedItems.length > 0 && (
                  <button
                    type="button"
                    onClick={
                      cleanedItems.length === 1
                        ? () => triggerDownload(cleanedItems[0])
                        : handleDownloadAll
                    }
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 hover:bg-zinc-800 dark:hover:bg-zinc-200 text-sm font-semibold transition-all cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {cleanedItems.length === 1
                        ? `Download Clean ${isVideoMode ? "Video" : "Image"} (${cleanedItems[0].result?.fileName})`
                        : `Download All ${cleanedItems.length} Clean ${isVideoMode ? "Videos" : "Images"}`}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Right Column: Live Inspector & Before/After Audit */}
            <div className="lg:col-span-7 space-y-5">
              {activeItem && (
                <div className="border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 rounded-xl p-5 space-y-5">
                  <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between border-b border-zinc-100 dark:border-zinc-800 pb-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-900 dark:text-zinc-100 shrink-0">
                        {isVideoMode ? (
                          <FileVideo className="w-5 h-5" />
                        ) : (
                          <FileImage className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {activeItem.file.name}
                        </h4>
                        <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                          {activeItem.report?.format || "Detecting…"} • {formatBytes(activeItem.file.size)}
                        </p>
                      </div>
                    </div>

                    {activeItem.result ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Verified Clean
                      </span>
                    ) : activeItem.report && activeItem.report.findings.length > 0 ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs font-semibold text-rose-700 dark:text-rose-300 shrink-0">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        {activeItem.report.findings.length} Metadata Signals Found
                      </span>
                    ) : activeItem.report ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        No Embedded Tags Found
                      </span>
                    ) : null}
                  </div>

                  {/* Preview */}
                  <div className="rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex items-center justify-center max-h-64">
                    {isVideoMode ? (
                      <video
                        key={activeItem.resultUrl || activeItem.previewUrl}
                        src={activeItem.resultUrl || activeItem.previewUrl}
                        controls
                        className="w-full max-h-64 bg-black"
                      />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={activeItem.resultUrl || activeItem.previewUrl}
                        alt={activeItem.file.name}
                        className="max-h-64 max-w-full object-contain"
                      />
                    )}
                  </div>

                  {activeItem.cleaning && (
                    <div className="p-4 rounded-xl bg-orange-50/60 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-900/40 space-y-2">
                      <div className="flex justify-between text-xs font-mono">
                        <span className="text-orange-800 dark:text-orange-300 font-medium">
                          {activeItem.progressStage || "Processing…"}
                        </span>
                        <span className="font-bold text-orange-700 dark:text-orange-300">
                          {activeItem.progress}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-orange-200/60 dark:bg-orange-950 overflow-hidden">
                        <div
                          className="h-full bg-orange-600 transition-all duration-200"
                          style={{ width: `${activeItem.progress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {activeItem.error && (
                    <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50 dark:bg-red-950/20 text-xs text-red-600 dark:text-red-400">
                      {activeItem.error}
                    </div>
                  )}

                  {/* Post-Clean Verification */}
                  {activeItem.result && (
                    <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/15 space-y-4">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                          <ShieldCheck className="w-4 h-4" />
                          <span>Post-Clean Binary Verification Passed</span>
                        </div>
                        <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                          {activeItem.result.methodUsed}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div className="p-3 rounded-lg bg-white dark:bg-zinc-900 border border-emerald-100 dark:border-emerald-900/40">
                          <span className="text-[10px] font-mono uppercase text-zinc-400 block">Metadata Tags</span>
                          <span className="font-bold text-zinc-900 dark:text-zinc-100 mt-0.5 block">
                            {activeItem.result.beforeReport.findings.length} →{" "}
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {activeItem.result.afterReport.findings.length} remaining
                            </span>
                          </span>
                        </div>

                        <div className="p-3 rounded-lg bg-white dark:bg-zinc-900 border border-emerald-100 dark:border-emerald-900/40">
                          <span className="text-[10px] font-mono uppercase text-zinc-400 block">AI / C2PA Signals</span>
                          <span className="font-bold text-zinc-900 dark:text-zinc-100 mt-0.5 block">
                            {activeItem.result.beforeReport.summary.aiCount} →{" "}
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {activeItem.result.afterReport.summary.aiCount} remaining
                            </span>
                          </span>
                        </div>

                        <div className="p-3 rounded-lg bg-white dark:bg-zinc-900 border border-emerald-100 dark:border-emerald-900/40">
                          <span className="text-[10px] font-mono uppercase text-zinc-400 block">Output Size</span>
                          <span className="font-bold text-zinc-900 dark:text-zinc-100 mt-0.5 block">
                            {formatBytes(activeItem.result.beforeReport.fileSize)} →{" "}
                            {formatBytes(activeItem.result.afterReport.fileSize)}
                          </span>
                        </div>
                      </div>

                      <div className="p-3 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 space-y-1.5 text-[11px] font-mono">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-zinc-400 flex items-center gap-1.5">
                            <Fingerprint className="w-3.5 h-3.5 text-orange-500" />
                            SHA-256 Fingerprint
                          </span>
                          <span
                            className={
                              activeItem.result.beforeReport.sha256 !== activeItem.result.afterReport.sha256
                                ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                                : "text-zinc-500"
                            }
                          >
                            {activeItem.result.beforeReport.sha256 !== activeItem.result.afterReport.sha256
                              ? "New Hash Verified ✓"
                              : "Identical Bytes"}
                          </span>
                        </div>
                        <div className="text-zinc-500 dark:text-zinc-400 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
                          <span>Before: {shortHash(activeItem.result.beforeReport.sha256)}</span>
                          <span className="hidden sm:inline">→</span>
                          <span className="text-zinc-800 dark:text-zinc-200">
                            After: {shortHash(activeItem.result.afterReport.sha256)}
                          </span>
                        </div>
                      </div>

                      <ul className="space-y-1 text-xs text-zinc-600 dark:text-zinc-300">
                        {activeItem.result.notes.map((note, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                            <span>{note}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Metadata Audit Table */}
                  {activeItem.report && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono font-semibold uppercase text-zinc-500 flex items-center gap-1.5">
                          <Eye className="w-3.5 h-3.5 text-orange-500" />
                          Original Metadata Audit ({activeItem.report.findings.length})
                        </span>
                        {activeItem.report.summary.totalMetadataBytes > 0 && (
                          <span className="text-[11px] font-mono text-zinc-400">
                            ~{formatBytes(activeItem.report.summary.totalMetadataBytes)} overhead
                          </span>
                        )}
                      </div>

                      {activeItem.report.findings.length === 0 ? (
                        <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400 flex items-start gap-2.5">
                          <Info className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                          <span>
                            {isVideoMode
                              ? "No standard udta, meta, QuickTime, XMP, or C2PA uuid tags were found. You can still run Deep Re-encode to build a brand-new container and fresh hash."
                              : "No standard EXIF, XMP, C2PA, or PNG prompt chunks were found. You can still run Deep Rebuild to guarantee a fresh container and new file hash."}
                          </span>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {(showAllTags
                            ? activeItem.report.findings
                            : activeItem.report.findings.slice(0, 8)
                          ).map((finding) => (
                            <div
                              key={finding.id}
                              className="p-3 rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border ${categoryBadgeStyle(
                                      finding.category
                                    )}`}
                                  >
                                    {categoryLabel(finding.category)}
                                  </span>
                                  <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                                    {finding.key}
                                  </span>
                                </div>
                                <span className="text-[10px] font-mono text-zinc-400">
                                  {finding.source}
                                  {finding.bytes ? ` • ${formatBytes(finding.bytes)}` : ""}
                                </span>
                              </div>
                              <p className="text-xs font-mono text-zinc-600 dark:text-zinc-400 break-all leading-relaxed">
                                {finding.value}
                              </p>
                            </div>
                          ))}

                          {activeItem.report.findings.length > 8 && (
                            <button
                              type="button"
                              onClick={() => setShowAllTags((v) => !v)}
                              className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                            >
                              {showAllTags
                                ? "Show fewer tags"
                                : `Show all ${activeItem.report.findings.length} detected tags`}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {cleanedItems.length > 0 && (
                <FeedbackWidget
                  toolName={
                    isVideoMode ? "Video Metadata Remover" : "Image Metadata Remover"
                  }
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Clean Feature Highlights */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
        <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs space-y-1">
          <div className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-orange-500" />
            {isVideoMode ? "Strips Video AI & C2PA Boxes" : "Strips AI Prompts & C2PA"}
          </div>
          <p className="text-zinc-500 dark:text-zinc-400 leading-relaxed">
            {isVideoMode
              ? "Removes MP4/MOV udta, meta, QuickTime/iTunes tags, C2PA uuid boxes, and creation dates safely."
              : "Removes ComfyUI/SD PNG chunks, XMP DigitalSourceType, C2PA/JUMBF manifests, EXIF, and GPS."}
          </p>
        </div>
        <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs space-y-1">
          <div className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
            <Fingerprint className="w-3.5 h-3.5 text-orange-500" />
            Post-Clean Audit
          </div>
          <p className="text-zinc-500 dark:text-zinc-400 leading-relaxed">
            Automatically re-scans every cleaned {isVideoMode ? "video" : "image"} and verifies the new SHA-256 hash.
          </p>
        </div>
        <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs space-y-1">
          <div className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-orange-500" />
            100% Local Sandbox
          </div>
          <p className="text-zinc-500 dark:text-zinc-400 leading-relaxed">
            All binary parsing and rebuilding happens strictly inside your browser memory with zero uploads.
          </p>
        </div>
      </div>
    </div>
  );
}
