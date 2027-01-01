"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  ShieldAlert,
  Upload,
  Download,
  Trash2,
  FileImage,
  FileVideo,
  CheckCircle2,
  ChevronDown,
  AlertTriangle,
  X,
  Plus,
  ArrowRight,
  SlidersHorizontal,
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
      return "text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40";
    case "privacy":
      return "text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/40";
    case "container":
      return "text-zinc-600 dark:text-zinc-400 bg-zinc-100 dark:bg-zinc-800";
    case "color":
      return "text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40";
  }
}

function categoryLabel(category: MetadataFinding["category"]): string {
  switch (category) {
    case "ai":
      return "AI";
    case "privacy":
      return "EXIF";
    case "container":
      return "Meta";
    case "color":
      return "ICC";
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
  const [showOptions, setShowOptions] = useState(false);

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
          setGlobalError("That looks like an image.");
        } else if (!isVideoMode && incoming.some(isVideoFile)) {
          setWrongMediaHint("video");
          setGlobalError("That looks like a video.");
        } else {
          setGlobalError(
            isVideoMode
              ? "Use MP4, MOV, M4V, WebM, or MKV."
              : "Use JPG, PNG, WebP, GIF, BMP, or AVIF."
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
          progressStage: isVideoMode ? "Cleaning video…" : "Cleaning image…",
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
    <div className="space-y-4 font-sans">
      {/* iOS Segmented Mode Switcher */}
      <div className="ios-segmented grid-cols-2 max-w-[240px]">
        <Link
          href="/images/metadata-remover"
          className={`ios-segment ${!isVideoMode ? "is-active" : ""}`}
        >
          <FileImage className="w-3.5 h-3.5" />
          <span>Image</span>
        </Link>
        <Link
          href="/media/video-metadata-remover"
          className={`ios-segment ${isVideoMode ? "is-active" : ""}`}
        >
          <FileVideo className="w-3.5 h-3.5" />
          <span>Video</span>
        </Link>
      </div>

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
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-red-50 dark:bg-red-950/30 text-xs text-red-600 dark:text-red-400">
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
              Open {wrongMediaHint === "video" ? "Video" : "Image"}
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      )}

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
          className={`rounded-2xl border border-dashed py-14 sm:py-16 px-6 text-center transition-colors cursor-pointer ${
            isDragging
              ? "border-orange-500 bg-orange-50/40 dark:bg-orange-950/20"
              : "border-zinc-300 dark:border-zinc-800 hover:border-orange-500 bg-zinc-50/70 dark:bg-zinc-900/40"
          }`}
        >
          <div className="w-12 h-12 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 flex items-center justify-center mx-auto text-zinc-900 dark:text-zinc-100 mb-3.5">
            <Upload className="w-5 h-5" strokeWidth={1.7} />
          </div>
          <p className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
            {isVideoMode ? "Select video" : "Select images"}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            {isVideoMode ? "MP4 · MOV · WebM · MKV" : "JPG · PNG · WebP · GIF · AVIF"}
          </p>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className="space-y-4"
        >
          {activeItem && (
            <>
              {/* Compact File Header */}
              <div className="flex items-center justify-between gap-2">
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

                <div className="flex items-center gap-1.5 shrink-0">
                  {!isVideoMode && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      aria-label="Add images"
                      className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowOptions((v) => !v)}
                    aria-expanded={showOptions}
                    className={`inline-flex items-center gap-1.5 px-3 h-9 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                      showOptions
                        ? "bg-zinc-900 dark:bg-white text-white dark:text-zinc-950"
                        : "bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300"
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Options</span>
                  </button>
                  <button
                    type="button"
                    onClick={clearAll}
                    aria-label="Clear"
                    className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-900 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Batch Strip (only when >1 item) */}
              {items.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => {
                        setActiveId(item.id);
                        setShowTags(false);
                      }}
                      className={`flex items-center gap-2 pl-1.5 pr-2.5 py-1.5 rounded-full border shrink-0 cursor-pointer transition-colors ${
                        item.id === activeItem.id
                          ? "border-orange-500 bg-orange-50/50 dark:bg-orange-950/20"
                          : "border-zinc-200 dark:border-zinc-800"
                      }`}
                    >
                      <div className="w-6 h-6 rounded-full overflow-hidden bg-zinc-100 dark:bg-zinc-900 shrink-0 flex items-center justify-center">
                        {!isVideoMode ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.resultUrl || item.previewUrl}
                            alt={item.file.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <FileVideo className="w-3 h-3 text-zinc-500" />
                        )}
                      </div>
                      <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200 max-w-[90px] truncate">
                        {item.file.name}
                      </span>
                      {item.result && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />}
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
                  ))}
                </div>
              )}

              {/* Preview */}
              <div className="rounded-2xl overflow-hidden bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center min-h-[200px] max-h-[320px]">
                {isVideoMode ? (
                  <video
                    key={activeItem.resultUrl || activeItem.previewUrl}
                    src={activeItem.resultUrl || activeItem.previewUrl}
                    controls
                    playsInline
                    className="w-full max-h-[320px] bg-black"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={activeItem.resultUrl || activeItem.previewUrl}
                    alt={activeItem.file.name}
                    className="max-h-[320px] max-w-full object-contain"
                  />
                )}
              </div>

              {/* Collapsible iOS Options Sheet */}
              {showOptions && (
                <div className="rounded-2xl bg-zinc-100/80 dark:bg-zinc-900/80 p-3.5 space-y-3">
                  {!isVideoMode ? (
                    <>
                      <div className="ios-segmented grid-cols-2">
                        <button
                          type="button"
                          onClick={() => setImageOptions((prev) => ({ ...prev, mode: "deep" }))}
                          className={`ios-segment ${imageOptions.mode === "deep" ? "is-active" : ""}`}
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
                          className={`ios-segment ${imageOptions.mode === "lossless" ? "is-active" : ""}`}
                        >
                          Lossless
                        </button>
                      </div>

                      <div className="rounded-xl bg-white dark:bg-zinc-950 divide-y divide-zinc-100 dark:divide-zinc-900 overflow-hidden">
                        {imageOptions.mode === "deep" && (
                          <>
                            <div className="flex items-center justify-between px-3.5 min-h-[44px] gap-3">
                              <span className="text-sm text-zinc-700 dark:text-zinc-300">Format</span>
                              <select
                                value={imageOptions.outputFormat}
                                onChange={(e) =>
                                  setImageOptions((prev) => ({
                                    ...prev,
                                    outputFormat: e.target.value as ImageCleanOptions["outputFormat"],
                                  }))
                                }
                                className="bg-transparent text-right text-sm font-medium text-zinc-900 dark:text-zinc-100 outline-none uppercase"
                              >
                                <option value="original" className="bg-white dark:bg-zinc-950">Auto</option>
                                <option value="png" className="bg-white dark:bg-zinc-950">PNG</option>
                                <option value="jpeg" className="bg-white dark:bg-zinc-950">JPEG</option>
                                <option value="webp" className="bg-white dark:bg-zinc-950">WebP</option>
                              </select>
                            </div>

                            {imageOptions.outputFormat !== "png" && (
                              <div className="px-3.5 py-2.5 space-y-1.5">
                                <div className="flex justify-between text-xs text-zinc-500">
                                  <span>Quality</span>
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

                            <div className="flex items-center justify-between px-3.5 min-h-[44px] gap-3">
                              <span className="text-sm text-zinc-700 dark:text-zinc-300">Pixel normalization</span>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={imageOptions.subtlePixelNormalize}
                                onClick={() =>
                                  setImageOptions((prev) => ({
                                    ...prev,
                                    subtlePixelNormalize: !prev.subtlePixelNormalize,
                                  }))
                                }
                                className={`ios-switch ${imageOptions.subtlePixelNormalize ? "is-on" : ""}`}
                              >
                                <span className="ios-switch-thumb" />
                              </button>
                            </div>
                          </>
                        )}

                        {imageOptions.mode === "lossless" && (
                          <div className="flex items-center justify-between px-3.5 min-h-[44px] gap-3">
                            <span className="text-sm text-zinc-700 dark:text-zinc-300">Keep ICC profile</span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={imageOptions.keepColorProfile}
                              onClick={() =>
                                setImageOptions((prev) => ({
                                  ...prev,
                                  keepColorProfile: !prev.keepColorProfile,
                                }))
                              }
                              className={`ios-switch ${imageOptions.keepColorProfile ? "is-on" : ""}`}
                            >
                              <span className="ios-switch-thumb" />
                            </button>
                          </div>
                        )}

                        <div className="flex items-center justify-between px-3.5 min-h-[44px] gap-3">
                          <span className="text-sm text-zinc-700 dark:text-zinc-300">Neutral filename</span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={imageOptions.neutralFilename}
                            onClick={() =>
                              setImageOptions((prev) => ({
                                ...prev,
                                neutralFilename: !prev.neutralFilename,
                              }))
                            }
                            className={`ios-switch ${imageOptions.neutralFilename ? "is-on" : ""}`}
                          >
                            <span className="ios-switch-thumb" />
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="ios-segmented grid-cols-2">
                        <button
                          type="button"
                          onClick={() => setVideoOptions((prev) => ({ ...prev, mode: "lossless" }))}
                          className={`ios-segment ${videoOptions.mode === "lossless" ? "is-active" : ""}`}
                        >
                          Fast Strip
                        </button>
                        <button
                          type="button"
                          onClick={() => setVideoOptions((prev) => ({ ...prev, mode: "reencode" }))}
                          className={`ios-segment ${videoOptions.mode === "reencode" ? "is-active" : ""}`}
                        >
                          Re-encode
                        </button>
                      </div>

                      <div className="rounded-xl bg-white dark:bg-zinc-950 divide-y divide-zinc-100 dark:divide-zinc-900 overflow-hidden">
                        <div className="flex items-center justify-between px-3.5 min-h-[44px] gap-3">
                          <span className="text-sm text-zinc-700 dark:text-zinc-300">Zero timestamps</span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={videoOptions.zeroTimestamps}
                            onClick={() =>
                              setVideoOptions((prev) => ({
                                ...prev,
                                zeroTimestamps: !prev.zeroTimestamps,
                              }))
                            }
                            className={`ios-switch ${videoOptions.zeroTimestamps ? "is-on" : ""}`}
                          >
                            <span className="ios-switch-thumb" />
                          </button>
                        </div>

                        {videoOptions.mode === "reencode" && (
                          <>
                            <div className="flex items-center justify-between px-3.5 min-h-[44px] gap-3">
                              <span className="text-sm text-zinc-700 dark:text-zinc-300">Bitrate</span>
                              <select
                                value={videoOptions.bitrateMbps}
                                onChange={(e) =>
                                  setVideoOptions((prev) => ({
                                    ...prev,
                                    bitrateMbps: Number(e.target.value),
                                  }))
                                }
                                className="bg-transparent text-right text-sm font-medium text-zinc-900 dark:text-zinc-100 outline-none"
                              >
                                <option value={2.5} className="bg-white dark:bg-zinc-950">2.5 Mbps</option>
                                <option value={5} className="bg-white dark:bg-zinc-950">5 Mbps</option>
                                <option value={8} className="bg-white dark:bg-zinc-950">8 Mbps</option>
                              </select>
                            </div>
                            <div className="flex items-center justify-between px-3.5 min-h-[44px] gap-3">
                              <span className="text-sm text-zinc-700 dark:text-zinc-300">Keep audio</span>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={videoOptions.preserveAudio}
                                onClick={() =>
                                  setVideoOptions((prev) => ({
                                    ...prev,
                                    preserveAudio: !prev.preserveAudio,
                                  }))
                                }
                                className={`ios-switch ${videoOptions.preserveAudio ? "is-on" : ""}`}
                              >
                                <span className="ios-switch-thumb" />
                              </button>
                            </div>
                          </>
                        )}

                        <div className="flex items-center justify-between px-3.5 min-h-[44px] gap-3">
                          <span className="text-sm text-zinc-700 dark:text-zinc-300">Neutral filename</span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={videoOptions.neutralFilename}
                            onClick={() =>
                              setVideoOptions((prev) => ({
                                ...prev,
                                neutralFilename: !prev.neutralFilename,
                              }))
                            }
                            className={`ios-switch ${videoOptions.neutralFilename ? "is-on" : ""}`}
                          >
                            <span className="ios-switch-thumb" />
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Compact Metadata Disclosure Pill */}
              {activeItem.report && (
                <div className="rounded-2xl bg-zinc-100/80 dark:bg-zinc-900/80 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowTags((v) => !v)}
                    className="w-full px-4 min-h-[44px] flex items-center justify-between text-xs cursor-pointer"
                  >
                    <span className="flex items-center gap-2 font-medium text-zinc-900 dark:text-zinc-100">
                      {activeItem.report.findings.length > 0 ? (
                        <ShieldAlert className="w-4 h-4 text-orange-500" />
                      ) : (
                        <ShieldCheck className="w-4 h-4 text-emerald-500" />
                      )}
                      {activeItem.report.findings.length === 0
                        ? "0 tags detected"
                        : `${activeItem.report.findings.length} tags detected`}
                      {activeItem.report.summary.aiCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400">
                          {activeItem.report.summary.aiCount} AI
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
                    <div className="mx-2 mb-2 rounded-xl bg-white dark:bg-zinc-950 divide-y divide-zinc-100 dark:divide-zinc-900 max-h-56 overflow-y-auto">
                      {activeItem.report.findings.map((f) => (
                        <div key={f.id} className="px-3.5 py-2.5 text-xs space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${categoryBadgeStyle(
                                  f.category
                                )}`}
                              >
                                {categoryLabel(f.category)}
                              </span>
                              {f.key}
                            </span>
                            <span className="text-[10.5px] text-zinc-400 font-mono">{f.source}</span>
                          </div>
                          <p className="text-[11px] font-mono text-zinc-500 truncate">{f.value}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Progress Bar */}
              {activeItem.cleaning && (
                <div className="rounded-2xl bg-zinc-100/80 dark:bg-zinc-900/80 px-4 py-3 space-y-1.5">
                  <div className="flex justify-between text-xs text-zinc-600 dark:text-zinc-400">
                    <span>{activeItem.progressStage || "Cleaning…"}</span>
                    <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      {activeItem.progress}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-orange-500 rounded-full transition-all duration-200"
                      style={{ width: `${activeItem.progress}%` }}
                    />
                  </div>
                </div>
              )}

              {activeItem.error && (
                <p className="text-xs text-red-600 dark:text-red-400 px-4 py-3 rounded-2xl bg-red-50 dark:bg-red-950/30">
                  {activeItem.error}
                </p>
              )}

              {/* Post-Clean Verification Pill */}
              {activeItem.result && (
                <div className="flex items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 text-xs">
                  <span className="flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    Clean · {activeItem.result.afterReport.findings.length} tags · New hash
                  </span>
                </div>
              )}

              {/* Full-Width Thumb-Friendly Actions */}
              <div className="flex items-center gap-2.5">
                {cleanedItems.length > 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={
                        cleanedItems.length === 1
                          ? () => triggerDownload(cleanedItems[0])
                          : handleDownloadAll
                      }
                      className="flex-1 min-h-[48px] px-5 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-[15px] font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.99] transition-all cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>
                        {cleanedItems.length === 1
                          ? "Download"
                          : `Download (${cleanedItems.length})`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCleanAll}
                      disabled={batchCleaning}
                      className="min-h-[48px] px-4 rounded-xl bg-zinc-100 dark:bg-zinc-900 text-sm font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer"
                    >
                      Re-run
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleCleanAll}
                      disabled={batchCleaning || items.some((i) => i.inspecting)}
                      className="flex-1 min-h-[48px] px-5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-[0.99] text-white text-[15px] font-semibold transition-all disabled:opacity-50 cursor-pointer"
                    >
                      {batchCleaning
                        ? "Cleaning…"
                        : items.length === 1
                        ? isVideoMode
                          ? "Clean Video"
                          : "Clean Image"
                        : `Clean ${items.length} Images`}
                    </button>
                    {batchCleaning && isVideoMode && videoOptions.mode === "reencode" && (
                      <button
                        type="button"
                        onClick={() => abortControllerRef.current?.abort()}
                        className="min-h-[48px] px-4 rounded-xl bg-zinc-100 dark:bg-zinc-900 text-sm font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
