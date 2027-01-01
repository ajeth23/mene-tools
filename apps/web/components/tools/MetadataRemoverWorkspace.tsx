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
  FileImage,
  FileVideo,
  CheckCircle2,
  ChevronDown,
  AlertTriangle,
  X,
  Plus,
  ArrowRight,
  Lock,
} from "lucide-react";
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
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function categoryBadgeStyle(category: MetadataFinding["category"]): string {
  switch (category) {
    case "ai":
      return "text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30";
    case "privacy":
      return "text-orange-600 dark:text-orange-400 border-orange-200 dark:border-orange-900/60 bg-orange-50/70 dark:bg-orange-950/30";
    case "container":
      return "text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900";
    case "color":
      return "text-sky-600 dark:text-sky-400 border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30";
  }
}

function categoryLabel(category: MetadataFinding["category"]): string {
  switch (category) {
    case "ai":
      return "AI / C2PA";
    case "privacy":
      return "EXIF / GPS";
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
  const [showTags, setShowTags] = useState(false);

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
          setGlobalError("That looks like an image file.");
        } else if (!isVideoMode && incoming.some(isVideoFile)) {
          setWrongMediaHint("video");
          setGlobalError("That looks like a video file.");
        } else {
          setGlobalError(
            isVideoMode
              ? "Unsupported file. Use MP4, MOV, M4V, WebM, or MKV."
              : "Unsupported file. Use JPG, PNG, WebP, GIF, BMP, or AVIF."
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
                entry.id === item.id ? { ...entry, inspecting: false, report } : entry
              )
            );
            if (isVideoMode && report.format !== "MP4/MOV") {
              setVideoOptions((prev) => ({ ...prev, mode: "reencode" }));
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : "Could not read metadata.";
            setItems((prev) =>
              prev.map((entry) =>
                entry.id === item.id ? { ...entry, inspecting: false, error: msg } : entry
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
      if (activeId === id) setActiveId(next[0]?.id || null);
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
    setShowTags(false);
  };

  const cleanSingleItem = async (item: MediaQueueItem) => {
    setItems((prev) =>
      prev.map((entry) => {
        if (entry.id !== item.id) return entry;
        if (entry.resultUrl) URL.revokeObjectURL(entry.resultUrl);
        return {
          ...entry,
          cleaning: true,
          progress: 12,
          progressStage: isVideoMode ? "Processing video…" : "Cleaning image…",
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
                progressStage: "",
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
      setTimeout(() => triggerDownload(item), idx * 160);
    });
  };

  return (
    <div className="space-y-5 font-sans">
      {/* Minimal Top Switcher */}
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
          <Link
            href="/images/metadata-remover"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              !isVideoMode
                ? "bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white border border-zinc-200 dark:border-zinc-700 font-semibold"
                : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
            }`}
          >
            <FileImage className="w-3.5 h-3.5" />
            <span>Image</span>
          </Link>
          <Link
            href="/media/video-metadata-remover"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              isVideoMode
                ? "bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white border border-zinc-200 dark:border-zinc-700 font-semibold"
                : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
            }`}
          >
            <FileVideo className="w-3.5 h-3.5" />
            <span>Video</span>
          </Link>
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          <Lock className="w-3.5 h-3.5" />
          <span>Local only</span>
        </span>
      </div>

      {/* Hidden File Input (reused for initial drop & "+ Add" button) */}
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
        className="hidden"
        aria-label={isVideoMode ? "Upload video" : "Upload images"}
      />

      {globalError && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50/70 dark:bg-red-950/20 text-xs text-red-600 dark:text-red-400">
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
              Switch to {wrongMediaHint === "video" ? "Video" : "Image"}
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      )}

      {/* Empty State Drop Zone */}
      {items.length === 0 ? (
        <div
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`border border-dashed rounded-xl py-16 px-6 text-center transition-colors cursor-pointer ${
            isDragging
              ? "border-orange-500 bg-orange-50/30 dark:bg-orange-950/10"
              : "border-zinc-300 dark:border-zinc-800 hover:border-orange-500 bg-zinc-50/50 dark:bg-zinc-950"
          }`}
        >
          <div className="w-11 h-11 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-center mx-auto text-zinc-900 dark:text-zinc-100 mb-4">
            <Upload className="w-5 h-5" strokeWidth={1.7} />
          </div>
          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {isVideoMode ? "Drop a video or click to browse" : "Drop images or click to browse"}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5">
            {isVideoMode
              ? "MP4 · MOV · M4V · WebM · MKV"
              : "JPG · PNG · WebP · GIF · AVIF — batch supported"}
          </p>
        </div>
      ) : (
        /* Active 2-Column Minimal Studio */
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
        >
          {/* Left: Preview & Compact Audit */}
          <div className="lg:col-span-7 space-y-4">
            {activeItem && (
              <>
                {/* File Bar */}
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {activeItem.result ? activeItem.result.fileName : activeItem.file.name}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {activeItem.report?.format || (isVideoMode ? "Video" : "Image")} ·{" "}
                      {formatBytes(
                        activeItem.result ? activeItem.result.blob.size : activeItem.file.size
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isVideoMode && (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-600 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={clearAll}
                      className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {/* Compact Batch Strip (only visible when >1 file queued) */}
                {items.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {items.map((item) => {
                      const isActive = item.id === activeItem.id;
                      return (
                        <div
                          key={item.id}
                          onClick={() => {
                            setActiveId(item.id);
                            setShowTags(false);
                          }}
                          className={`group relative flex items-center gap-2 pl-1.5 pr-2 py-1.5 rounded-lg border shrink-0 cursor-pointer transition-colors ${
                            isActive
                              ? "border-orange-500 bg-orange-50/40 dark:bg-orange-950/20"
                              : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-400"
                          }`}
                        >
                          <div className="w-7 h-7 rounded overflow-hidden bg-zinc-100 dark:bg-zinc-900 shrink-0 flex items-center justify-center">
                            {!isVideoMode ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.resultUrl || item.previewUrl}
                                alt={item.file.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <FileVideo className="w-3.5 h-3.5 text-zinc-500" />
                            )}
                          </div>
                          <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300 max-w-[100px] truncate">
                            {item.file.name}
                          </span>
                          {item.result && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeItem(item.id);
                            }}
                            aria-label={`Remove ${item.file.name}`}
                            className="text-zinc-400 hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Media Preview */}
                <div className="rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex items-center justify-center min-h-[220px] max-h-[340px]">
                  {isVideoMode ? (
                    <video
                      key={activeItem.resultUrl || activeItem.previewUrl}
                      src={activeItem.resultUrl || activeItem.previewUrl}
                      controls
                      className="w-full max-h-[340px] bg-black"
                    />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={activeItem.resultUrl || activeItem.previewUrl}
                      alt={activeItem.file.name}
                      className="max-h-[340px] max-w-full object-contain"
                    />
                  )}
                </div>

                {/* Progress Bar (during video re-encode) */}
                {activeItem.cleaning && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-zinc-500">
                      <span>{activeItem.progressStage || "Cleaning…"}</span>
                      <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                        {activeItem.progress}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-orange-500 transition-all duration-200"
                        style={{ width: `${activeItem.progress}%` }}
                      />
                    </div>
                  </div>
                )}

                {activeItem.error && (
                  <p className="text-xs text-red-600 dark:text-red-400 px-3 py-2.5 rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50/70 dark:bg-red-950/20">
                    {activeItem.error}
                  </p>
                )}

                {/* Compact Post-Clean Result Strip */}
                {activeItem.result && (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20">
                    <div className="flex items-center gap-2.5 text-xs">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                        Verified clean
                      </span>
                      <span className="text-emerald-700/80 dark:text-emerald-400/80">
                        {activeItem.result.beforeReport.findings.length} →{" "}
                        {activeItem.result.afterReport.findings.length} tags ·{" "}
                        {activeItem.result.beforeReport.sha256 !== activeItem.result.afterReport.sha256
                          ? "New SHA-256"
                          : "Same hash"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => triggerDownload(activeItem)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>
                  </div>
                )}

                {/* Compact Collapsible Metadata Inspector */}
                {activeItem.report && (
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowTags((v) => !v)}
                      className="w-full px-4 py-3 flex items-center justify-between text-xs hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2 font-medium text-zinc-900 dark:text-zinc-100">
                        {activeItem.report.findings.length > 0 ? (
                          <ShieldAlert className="w-4 h-4 text-orange-500" />
                        ) : (
                          <ShieldCheck className="w-4 h-4 text-emerald-500" />
                        )}
                        {activeItem.report.findings.length === 0
                          ? "No embedded metadata found"
                          : `${activeItem.report.findings.length} metadata ${
                              activeItem.report.findings.length === 1 ? "tag" : "tags"
                            } detected`}
                        {activeItem.report.summary.aiCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/60">
                            {activeItem.report.summary.aiCount} AI / C2PA
                          </span>
                        )}
                      </span>
                      {activeItem.report.findings.length > 0 && (
                        <ChevronDown
                          className={`w-4 h-4 text-zinc-400 transition-transform ${
                            showTags ? "rotate-180" : ""
                          }`}
                        />
                      )}
                    </button>

                    {showTags && activeItem.report.findings.length > 0 && (
                      <div className="border-t border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800/80 max-h-60 overflow-y-auto">
                        {activeItem.report.findings.map((f) => (
                          <div key={f.id} className="px-4 py-2.5 text-xs space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${categoryBadgeStyle(
                                    f.category
                                  )}`}
                                >
                                  {categoryLabel(f.category)}
                                </span>
                                {f.key}
                              </span>
                              <span className="text-[11px] text-zinc-400 font-mono">{f.source}</span>
                            </div>
                            <p className="text-[11.5px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                              {f.value}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right: Clean Minimal Controls */}
          <div className="lg:col-span-5 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-5 bg-white dark:bg-zinc-950">
            {!isVideoMode ? (
              <>
                <div className="space-y-2">
                  <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400 block">
                    Method
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
                    <button
                      type="button"
                      onClick={() => setImageOptions((prev) => ({ ...prev, mode: "deep" }))}
                      className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        imageOptions.mode === "deep"
                          ? "bg-white dark:bg-zinc-950 text-zinc-950 dark:text-white border border-zinc-200 dark:border-zinc-700 font-semibold"
                          : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                      }`}
                    >
                      Deep Rebuild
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
                      className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        imageOptions.mode === "lossless"
                          ? "bg-white dark:bg-zinc-950 text-zinc-950 dark:text-white border border-zinc-200 dark:border-zinc-700 font-semibold"
                          : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                      }`}
                    >
                      Lossless Strip
                    </button>
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {imageOptions.mode === "deep"
                      ? "Rebuilds pixels into a brand-new container."
                      : "Removes metadata chunks with bit-exact pixels."}
                  </p>
                </div>

                {imageOptions.mode === "deep" && (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400 block">
                        Format
                      </label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(["original", "png", "jpeg", "webp"] as const).map((fmt) => (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() => setImageOptions((prev) => ({ ...prev, outputFormat: fmt }))}
                            className={`py-1.5 rounded-lg border text-xs font-medium uppercase cursor-pointer transition-colors ${
                              imageOptions.outputFormat === fmt
                                ? "bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 border-transparent"
                                : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400"
                            }`}
                          >
                            {fmt === "original" ? "Auto" : fmt}
                          </button>
                        ))}
                      </div>
                    </div>

                    {imageOptions.outputFormat !== "png" && (
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs">
                          <span className="text-zinc-500 dark:text-zinc-400">Quality</span>
                          <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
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
                          className="w-full accent-orange-500 h-1.5 bg-zinc-200 dark:bg-zinc-800 rounded-lg appearance-none cursor-pointer"
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2.5 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                  {imageOptions.mode === "deep" && (
                    <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={imageOptions.subtlePixelNormalize}
                        onChange={(e) =>
                          setImageOptions((prev) => ({
                            ...prev,
                            subtlePixelNormalize: e.target.checked,
                          }))
                        }
                        className="accent-orange-500 w-4 h-4 rounded"
                      />
                      <span>Subtle pixel normalization (±1 LSB)</span>
                    </label>
                  )}

                  {imageOptions.mode === "lossless" && (
                    <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={imageOptions.keepColorProfile}
                        onChange={(e) =>
                          setImageOptions((prev) => ({
                            ...prev,
                            keepColorProfile: e.target.checked,
                          }))
                        }
                        className="accent-orange-500 w-4 h-4 rounded"
                      />
                      <span>Keep ICC color profile</span>
                    </label>
                  )}

                  <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={imageOptions.neutralFilename}
                      onChange={(e) =>
                        setImageOptions((prev) => ({
                          ...prev,
                          neutralFilename: e.target.checked,
                        }))
                      }
                      className="accent-orange-500 w-4 h-4 rounded"
                    />
                    <span>Neutral filename (IMG_XXXX)</span>
                  </label>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400 block">
                    Method
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
                    <button
                      type="button"
                      onClick={() => setVideoOptions((prev) => ({ ...prev, mode: "lossless" }))}
                      className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        videoOptions.mode === "lossless"
                          ? "bg-white dark:bg-zinc-950 text-zinc-950 dark:text-white border border-zinc-200 dark:border-zinc-700 font-semibold"
                          : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                      }`}
                    >
                      Fast Strip
                    </button>
                    <button
                      type="button"
                      onClick={() => setVideoOptions((prev) => ({ ...prev, mode: "reencode" }))}
                      className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        videoOptions.mode === "reencode"
                          ? "bg-white dark:bg-zinc-950 text-zinc-950 dark:text-white border border-zinc-200 dark:border-zinc-700 font-semibold"
                          : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                      }`}
                    >
                      Deep Re-encode
                    </button>
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {videoOptions.mode === "lossless"
                      ? "Instant MP4/MOV atom scrub with zero quality loss."
                      : "Rebuilds frames & audio locally into a fresh container."}
                  </p>
                </div>

                {videoOptions.mode === "reencode" && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400 block">
                      Bitrate
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[2.5, 5, 8].map((mbps) => (
                        <button
                          key={mbps}
                          type="button"
                          onClick={() => setVideoOptions((prev) => ({ ...prev, bitrateMbps: mbps }))}
                          className={`py-1.5 rounded-lg border text-xs font-mono cursor-pointer transition-colors ${
                            videoOptions.bitrateMbps === mbps
                              ? "bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 border-transparent"
                              : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400"
                          }`}
                        >
                          {mbps} Mbps
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2.5 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                  <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={videoOptions.zeroTimestamps}
                      onChange={(e) =>
                        setVideoOptions((prev) => ({ ...prev, zeroTimestamps: e.target.checked }))
                      }
                      className="accent-orange-500 w-4 h-4 rounded"
                    />
                    <span>Zero creation timestamps</span>
                  </label>

                  {videoOptions.mode === "reencode" && (
                    <>
                      <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={videoOptions.preserveAudio}
                          onChange={(e) =>
                            setVideoOptions((prev) => ({
                              ...prev,
                              preserveAudio: e.target.checked,
                            }))
                          }
                          className="accent-orange-500 w-4 h-4 rounded"
                        />
                        <span>Preserve audio</span>
                      </label>

                      <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={videoOptions.subtlePixelNormalize}
                          onChange={(e) =>
                            setVideoOptions((prev) => ({
                              ...prev,
                              subtlePixelNormalize: e.target.checked,
                            }))
                          }
                          className="accent-orange-500 w-4 h-4 rounded"
                        />
                        <span>Subtle frame normalization</span>
                      </label>
                    </>
                  )}

                  <label className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={videoOptions.neutralFilename}
                      onChange={(e) =>
                        setVideoOptions((prev) => ({
                          ...prev,
                          neutralFilename: e.target.checked,
                        }))
                      }
                      className="accent-orange-500 w-4 h-4 rounded"
                    />
                    <span>Neutral filename (VID_XXXX)</span>
                  </label>
                </div>
              </>
            )}

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleCleanAll}
                disabled={batchCleaning || items.some((i) => i.inspecting)}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                {batchCleaning ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Cleaning…</span>
                  </>
                ) : (
                  <span>
                    {items.length === 1
                      ? isVideoMode
                        ? "Clean Video"
                        : "Clean Image"
                      : `Clean ${items.length} ${isVideoMode ? "Videos" : "Images"}`}
                  </span>
                )}
              </button>

              {batchCleaning && isVideoMode && videoOptions.mode === "reencode" && (
                <button
                  type="button"
                  onClick={() => abortControllerRef.current?.abort()}
                  className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-red-500 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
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
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 hover:opacity-90 text-sm font-semibold transition-opacity cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {cleanedItems.length === 1
                      ? "Download"
                      : `Download all (${cleanedItems.length})`}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
