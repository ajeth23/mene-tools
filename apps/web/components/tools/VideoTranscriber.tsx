"use client";

import { useState, useRef, useEffect } from "react";
import {
  Upload,
  RefreshCw,
  Copy,
  Check,
  Download,
  Lock,
  X,
  AlertTriangle,
  Play,
} from "lucide-react";
import {
  extractAudio16kMono,
  formatShortTime,
  chunksToSrt,
  chunksToVtt,
  TranscriptChunk,
} from "@/lib/audio-extract";

type ModelTier = "tiny" | "base" | "small";
type OutputTab = "text" | "timestamps" | "srt" | "vtt";

const MODEL_OPTIONS: Record<ModelTier, { id: string; label: string; size: string }> = {
  tiny: { id: "onnx-community/whisper-tiny", label: "Fast", size: "~40 MB" },
  base: { id: "onnx-community/whisper-base", label: "Balanced", size: "~75 MB" },
  small: { id: "onnx-community/whisper-small", label: "Accurate", size: "~250 MB" },
};

const LANGUAGES = [
  { code: "auto", label: "Auto-detect" },
  { code: "english", label: "English" },
  { code: "spanish", label: "Spanish" },
  { code: "french", label: "French" },
  { code: "german", label: "German" },
  { code: "japanese", label: "Japanese" },
  { code: "chinese", label: "Chinese" },
  { code: "korean", label: "Korean" },
  { code: "tagalog", label: "Tagalog / Filipino" },
  { code: "portuguese", label: "Portuguese" },
  { code: "hindi", label: "Hindi" },
  { code: "arabic", label: "Arabic" },
];

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export default function VideoTranscriber() {
  const [file, setFile] = useState<File | null>(null);
  const [mediaUrl, setMediaUrl] = useState<string>("");
  const [isVideo, setIsVideo] = useState<boolean>(true);
  const [duration, setDuration] = useState<number>(0);

  const [modelTier, setModelTier] = useState<ModelTier>("base");
  const [language, setLanguage] = useState<string>("auto");
  const [task, setTask] = useState<"transcribe" | "translate">("transcribe");

  const [loading, setLoading] = useState<boolean>(false);
  const [stage, setStage] = useState<string>("");
  const [progress, setProgress] = useState<number>(0);
  const [deviceUsed, setDeviceUsed] = useState<string>("");
  const [error, setError] = useState<string>("");

  const [transcript, setTranscript] = useState<string>("");
  const [chunks, setChunks] = useState<TranscriptChunk[]>([]);
  const [activeTab, setActiveTab] = useState<OutputTab>("text");
  const [copied, setCopied] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const mediaUrlRef = useRef<string>("");

  useEffect(() => {
    mediaUrlRef.current = mediaUrl;
  }, [mediaUrl]);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      if (mediaUrlRef.current) URL.revokeObjectURL(mediaUrlRef.current);
    };
  }, []);

  const handleSelectFile = (f: File) => {
    const valid =
      f.type.startsWith("video/") ||
      f.type.startsWith("audio/") ||
      /\.(mp4|mov|m4v|webm|mkv|mp3|wav|m4a|ogg|flac)$/i.test(f.name);

    if (!valid) {
      setError("Unsupported file. Use MP4, MOV, WebM, MP3, WAV, or M4A.");
      return;
    }

    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    const url = URL.createObjectURL(f);

    setFile(f);
    setMediaUrl(url);
    setIsVideo(
      f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name)
    );
    setDuration(0);
    setError("");
    setTranscript("");
    setChunks([]);
    setDeviceUsed("");
    setProgress(0);
    setStage("");
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      handleSelectFile(e.target.files[0]);
      e.target.value = "";
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.[0]) {
      handleSelectFile(e.dataTransfer.files[0]);
    }
  };

  const handleReset = () => {
    workerRef.current?.terminate();
    workerRef.current = null;
    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    setFile(null);
    setMediaUrl("");
    setDuration(0);
    setLoading(false);
    setProgress(0);
    setStage("");
    setError("");
    setTranscript("");
    setChunks([]);
    setDeviceUsed("");
  };

  const handleCancel = () => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setLoading(false);
    setStage("");
    setProgress(0);
  };

  const handleTranscribe = async () => {
    if (!file || loading) return;
    setLoading(true);
    setError("");
    setTranscript("");
    setChunks([]);
    setProgress(5);
    setStage("Extracting 16 kHz audio locally…");

    try {
      const { audio, duration: audioDur } = await extractAudio16kMono(file);
      if (audioDur > 0) setDuration(audioDur);

      if (!workerRef.current) {
        workerRef.current = new Worker(
          new URL("@/lib/whisper-worker.ts", import.meta.url),
          { type: "module" }
        );
      }

      const worker = workerRef.current;

      await new Promise<void>((resolve, reject) => {
        const onMessage = (e: MessageEvent) => {
          const msg = e.data;
          if (msg.type === "status") {
            setStage(msg.stage);
            if (typeof msg.progress === "number") setProgress(msg.progress);
          } else if (msg.type === "download") {
            setStage(`Downloading model (${msg.progress}%)…`);
            setProgress(Math.max(10, Math.min(90, msg.progress)));
          } else if (msg.type === "complete") {
            cleanup();
            setTranscript(msg.text || "");
            setChunks(Array.isArray(msg.chunks) ? msg.chunks : []);
            setDeviceUsed(msg.device ? String(msg.device).toUpperCase() : "LOCAL");
            setProgress(100);
            setStage("");
            resolve();
          } else if (msg.type === "error") {
            cleanup();
            reject(new Error(msg.message || "Transcription failed."));
          }
        };

        const onError = (err: ErrorEvent) => {
          cleanup();
          reject(new Error(err.message || "Worker execution error."));
        };

        const cleanup = () => {
          worker.removeEventListener("message", onMessage);
          worker.removeEventListener("error", onError);
        };

        worker.addEventListener("message", onMessage);
        worker.addEventListener("error", onError);

        worker.postMessage(
          {
            type: "transcribe",
            audio,
            modelId: MODEL_OPTIONS[modelTier].id,
            language,
            task,
          },
          [audio.buffer]
        );
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not transcribe this file. Try a shorter clip or Fast model."
      );
    } finally {
      setLoading(false);
    }
  };

  const seekTo = (seconds: number) => {
    if (!mediaRef.current || !Number.isFinite(seconds)) return;
    mediaRef.current.currentTime = seconds;
    mediaRef.current.play().catch(() => {});
  };

  const srtContent = chunks.length > 0 ? chunksToSrt(chunks, duration) : "";
  const vttContent = chunks.length > 0 ? chunksToVtt(chunks, duration) : "";

  const activeTextOutput =
    activeTab === "srt"
      ? srtContent
      : activeTab === "vtt"
      ? vttContent
      : activeTab === "timestamps"
      ? chunks
          .map((c) => `[${formatShortTime(c.timestamp[0])}] ${c.text}`)
          .join("\n")
      : transcript;

  const handleCopy = () => {
    if (!activeTextOutput) return;
    navigator.clipboard.writeText(activeTextOutput);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = (ext: "txt" | "srt" | "vtt") => {
    const content =
      ext === "srt" ? srtContent : ext === "vtt" ? vttContent : transcript;
    if (!content) return;
    const base = file
      ? file.name.substring(0, file.name.lastIndexOf(".")) || file.name
      : "transcript";
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${base}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 font-sans">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-zinc-500 dark:text-zinc-400">
          Whisper ONNX · Cached in browser
        </span>
        <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          <Lock className="w-3.5 h-3.5" />
          <span>Local only</span>
        </span>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,audio/*,.mp4,.mov,.m4v,.webm,.mkv,.mp3,.wav,.m4a,.ogg,.flac"
        onChange={handleFileInput}
        className="hidden"
        aria-label="Upload video or audio to transcribe"
      />

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50/70 dark:bg-red-950/20 text-xs text-red-600 dark:text-red-400">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!file ? (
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
            Drop a video or audio file, or click to browse
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5">
            MP4 · MOV · WebM · MP3 · WAV · M4A — exports TXT, SRT &amp; VTT
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Media Preview + Transcript Output */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  {file.name}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {formatBytes(file.size)}
                  {duration > 0 ? ` · ${formatShortTime(duration)}` : ""}
                  {deviceUsed ? ` · ${deviceUsed}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer shrink-0"
              >
                Clear
              </button>
            </div>

            <div className="rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex items-center justify-center">
              {isVideo ? (
                <video
                  ref={mediaRef as React.RefObject<HTMLVideoElement>}
                  src={mediaUrl}
                  controls
                  onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
                  className="w-full max-h-[280px] bg-black"
                />
              ) : (
                <div className="w-full p-5">
                  <audio
                    ref={mediaRef as React.RefObject<HTMLAudioElement>}
                    src={mediaUrl}
                    controls
                    onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
                    className="w-full"
                  />
                </div>
              )}
            </div>

            {loading && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-zinc-500">
                  <span>{stage || "Transcribing…"}</span>
                  <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                    {progress}%
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-orange-500 transition-all duration-200"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Transcript Result Panel */}
            {transcript && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: "text", label: "Text" },
                        { id: "timestamps", label: "Timestamps" },
                        { id: "srt", label: "SRT" },
                        { id: "vtt", label: "VTT" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                          activeTab === tab.id
                            ? "bg-zinc-900 dark:bg-white text-white dark:text-zinc-950"
                            : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 cursor-pointer"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload("txt")}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs font-mono text-zinc-600 dark:text-zinc-400 hover:border-zinc-400 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      TXT
                    </button>
                    {chunks.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleDownload("srt")}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs font-mono text-zinc-600 dark:text-zinc-400 hover:border-zinc-400 cursor-pointer"
                        >
                          SRT
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownload("vtt")}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs font-mono text-zinc-600 dark:text-zinc-400 hover:border-zinc-400 cursor-pointer"
                        >
                          VTT
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="p-4 max-h-80 overflow-y-auto">
                  {activeTab === "timestamps" && chunks.length > 0 ? (
                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                      {chunks.map((chunk, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => seekTo(chunk.timestamp[0] ?? 0)}
                          className="w-full py-2 text-left flex items-start gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 rounded px-1.5 transition-colors cursor-pointer group"
                        >
                          <span className="inline-flex items-center gap-1 text-xs font-mono text-orange-600 dark:text-orange-400 shrink-0 pt-0.5">
                            <Play className="w-2.5 h-2.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                            {formatShortTime(chunk.timestamp[0])}
                          </span>
                          <span className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
                            {chunk.text}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <pre className="whitespace-pre-wrap break-words text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed font-sans">
                      {activeTextOutput}
                    </pre>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right: Minimal Controls */}
          <div className="lg:col-span-5 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 space-y-5 bg-white dark:bg-zinc-950">
            <div className="space-y-2">
              <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400 block">
                Model
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(["tiny", "base", "small"] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    disabled={loading}
                    onClick={() => setModelTier(tier)}
                    className={`py-2 px-2 rounded-lg border text-center transition-colors cursor-pointer ${
                      modelTier === tier
                        ? "border-orange-500 bg-orange-50/50 dark:bg-orange-950/20 text-zinc-950 dark:text-white"
                        : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400"
                    }`}
                  >
                    <span className="block text-xs font-semibold">
                      {MODEL_OPTIONS[tier].label}
                    </span>
                    <span className="block text-[10.5px] font-mono text-zinc-400 mt-0.5">
                      {MODEL_OPTIONS[tier].size}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="whisper-lang"
                className="text-xs font-medium text-zinc-500 dark:text-zinc-400 block"
              >
                Language
              </label>
              <select
                id="whisper-lang"
                disabled={loading}
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400 block">
                Task
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setTask("transcribe")}
                  className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    task === "transcribe"
                      ? "bg-white dark:bg-zinc-950 text-zinc-950 dark:text-white border border-zinc-200 dark:border-zinc-700 font-semibold"
                      : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                  }`}
                >
                  Transcribe
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setTask("translate")}
                  className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    task === "translate"
                      ? "bg-white dark:bg-zinc-950 text-zinc-950 dark:text-white border border-zinc-200 dark:border-zinc-700 font-semibold"
                      : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                  }`}
                >
                  Translate to EN
                </button>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleTranscribe}
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Transcribing…</span>
                  </>
                ) : (
                  <span>Transcribe Locally</span>
                )}
              </button>

              {loading && (
                <button
                  type="button"
                  onClick={handleCancel}
                  className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-red-500 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
