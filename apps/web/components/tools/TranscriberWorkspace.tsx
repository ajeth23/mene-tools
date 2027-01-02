"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import {
  Upload,
  Copy,
  Check,
  Download,
  X,
  AlertTriangle,
  Play,
  SlidersHorizontal,
  FileVideo,
  FileAudio,
  ArrowRight,
} from "lucide-react";
import {
  extractAudio16kMono,
  formatShortTime,
  chunksToSrt,
  chunksToVtt,
  TranscriptChunk,
} from "@/lib/audio-extract";

interface TranscriberWorkspaceProps {
  mode: "video" | "audio";
}

type ModelTier = "tiny" | "base" | "small";
type OutputTab = "text" | "timestamps" | "srt" | "vtt";

const MODEL_OPTIONS: Record<
  ModelTier,
  { id: string; label: string; size: string; hint: string }
> = {
  tiny: {
    id: "onnx-community/whisper-tiny",
    label: "Fast",
    size: "40 MB",
    hint: "Whisper Tiny",
  },
  base: {
    id: "onnx-community/whisper-base",
    label: "Balanced",
    size: "75 MB",
    hint: "Whisper Base",
  },
  small: {
    id: "onnx-community/whisper-small",
    label: "Accurate",
    size: "250 MB",
    hint: "Whisper Small",
  },
};

const LANGUAGES = [
  { code: "auto", label: "Auto" },
  { code: "english", label: "English" },
  { code: "spanish", label: "Spanish" },
  { code: "french", label: "French" },
  { code: "german", label: "German" },
  { code: "japanese", label: "Japanese" },
  { code: "chinese", label: "Chinese" },
  { code: "korean", label: "Korean" },
  { code: "tagalog", label: "Tagalog" },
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

export default function TranscriberWorkspace({ mode }: TranscriberWorkspaceProps) {
  const isAudioMode = mode === "audio";
  const [file, setFile] = useState<File | null>(null);
  const [mediaUrl, setMediaUrl] = useState<string>("");
  const [duration, setDuration] = useState<number>(0);

  const [modelTier, setModelTier] = useState<ModelTier>("tiny");
  const [language, setLanguage] = useState<string>("auto");
  const [task, setTask] = useState<"transcribe" | "translate">("transcribe");
  const [showOptions, setShowOptions] = useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(false);
  const [phase, setPhase] = useState<"idle" | "extracting" | "downloading" | "transcribing">("idle");
  const [stage, setStage] = useState<string>("");
  const [progress, setProgress] = useState<number>(0);
  const [deviceUsed, setDeviceUsed] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [wrongMediaHint, setWrongMediaHint] = useState<"video" | "audio" | null>(null);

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
    setError("");
    setWrongMediaHint(null);

    const isVid =
      f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv|ogv)$/i.test(f.name);
    const isAud =
      f.type.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|flac|aac|opus)$/i.test(f.name);

    if (isAudioMode && !isAud) {
      if (isVid) {
        setWrongMediaHint("video");
        setError("That looks like a video file.");
      } else {
        setError("Use MP3, WAV, M4A, OGG, FLAC, or AAC.");
      }
      return;
    }

    if (!isAudioMode && !isVid) {
      if (isAud) {
        setWrongMediaHint("audio");
        setError("That looks like an audio file.");
      } else {
        setError("Use MP4, MOV, M4V, WebM, or MKV.");
      }
      return;
    }

    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    const url = URL.createObjectURL(f);

    setFile(f);
    setMediaUrl(url);
    setDuration(0);
    setTranscript("");
    setChunks([]);
    setDeviceUsed("");
    setProgress(0);
    setStage("");
    setPhase("idle");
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
    setPhase("idle");
    setProgress(0);
    setStage("");
    setError("");
    setWrongMediaHint(null);
    setTranscript("");
    setChunks([]);
    setDeviceUsed("");
  };

  const handleCancel = () => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setLoading(false);
    setPhase("idle");
    setStage("");
    setProgress(0);
  };

  const handleTranscribe = async () => {
    if (!file || loading) return;
    setLoading(true);
    setPhase("extracting");
    setError("");
    setTranscript("");
    setChunks([]);
    setProgress(0);
    setStage(isAudioMode ? "Decoding audio…" : "Extracting audio…");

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
            if (msg.phase === "transcribing") {
              setPhase("transcribing");
              setStage(msg.stage);
              setProgress(100);
            } else {
              setStage(msg.stage);
            }
          } else if (msg.type === "download") {
            setPhase("downloading");
            const pct = typeof msg.progress === "number" ? msg.progress : 0;
            setProgress((prev) => Math.max(prev, pct));
            const mbInfo =
              msg.totalMB > 0 ? ` · ${msg.loadedMB}/${msg.totalMB} MB` : "";
            setStage(`Downloading ${MODEL_OPTIONS[modelTier].hint}${mbInfo}`);
          } else if (msg.type === "complete") {
            cleanup();
            setTranscript(msg.text || "");
            setChunks(Array.isArray(msg.chunks) ? msg.chunks : []);
            setDeviceUsed(msg.device ? String(msg.device).toUpperCase() : "");
            setPhase("idle");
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
          reject(new Error(err.message || "Worker error."));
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
      setPhase("idle");
      setError(
        err instanceof Error ? err.message : "Could not transcribe this file."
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
    <div className="space-y-4 font-sans">
      {/* iOS Segmented Mode Switcher: Video | Audio */}
      <div className="ios-segmented grid-cols-2 max-w-[240px]">
        <Link
          href="/media/video-transcriber"
          className={`ios-segment ${!isAudioMode ? "is-active" : ""}`}
        >
          <FileVideo className="w-3.5 h-3.5" />
          <span>Video</span>
        </Link>
        <Link
          href="/media/audio-transcriber"
          className={`ios-segment ${isAudioMode ? "is-active" : ""}`}
        >
          <FileAudio className="w-3.5 h-3.5" />
          <span>Audio</span>
        </Link>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept={
          isAudioMode
            ? "audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac,.opus"
            : "video/*,.mp4,.mov,.m4v,.webm,.mkv,.ogv"
        }
        onChange={handleFileInput}
        className="hidden"
        aria-label={isAudioMode ? "Upload audio" : "Upload video"}
      />

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-red-50 dark:bg-red-950/30 text-xs text-red-600 dark:text-red-400">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </span>
          {wrongMediaHint && (
            <Link
              href={
                wrongMediaHint === "audio"
                  ? "/media/audio-transcriber"
                  : "/media/video-transcriber"
              }
              className="inline-flex items-center gap-1 font-semibold underline"
            >
              Open {wrongMediaHint === "audio" ? "Audio" : "Video"} Transcriber
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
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
            {isAudioMode ? "Select audio" : "Select video"}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            {isAudioMode ? "MP3 · WAV · M4A · OGG · FLAC" : "MP4 · MOV · WebM · MKV"}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* File Pill Header */}
          <div className="flex items-center justify-between gap-2">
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
            <div className="flex items-center gap-1.5 shrink-0">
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
                <span>Language</span>
              </button>
              <button
                type="button"
                onClick={handleReset}
                aria-label="Clear file"
                className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-900 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Media Preview */}
          <div className="rounded-2xl overflow-hidden bg-zinc-100 dark:bg-zinc-900">
            {!isAudioMode ? (
              <video
                ref={mediaRef as React.RefObject<HTMLVideoElement>}
                src={mediaUrl}
                controls
                playsInline
                onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
                className="w-full max-h-[260px] sm:max-h-[300px] bg-black"
              />
            ) : (
              <div className="p-4">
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

          {/* Always-Visible Whisper Model Picker */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Model
              </span>
              <span className="text-[11px] text-zinc-400">
                {MODEL_OPTIONS[modelTier].hint} · {MODEL_OPTIONS[modelTier].size}
              </span>
            </div>
            <div className="ios-segmented grid-cols-3">
              {(["tiny", "base", "small"] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  disabled={loading}
                  onClick={() => setModelTier(tier)}
                  className={`ios-segment ${modelTier === tier ? "is-active" : ""}`}
                >
                  <span>{MODEL_OPTIONS[tier].label}</span>
                  <span className="text-[10px] opacity-60 hidden sm:inline">
                    {MODEL_OPTIONS[tier].size}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Collapsible Language & Translate Sheet */}
          {showOptions && (
            <div className="rounded-2xl bg-zinc-100/80 dark:bg-zinc-900/80 p-3">
              <div className="rounded-xl bg-white dark:bg-zinc-950 divide-y divide-zinc-100 dark:divide-zinc-900 overflow-hidden">
                <div className="flex items-center justify-between px-3.5 min-h-[44px] gap-3">
                  <label htmlFor="whisper-lang" className="text-sm text-zinc-700 dark:text-zinc-300">
                    Language
                  </label>
                  <select
                    id="whisper-lang"
                    disabled={loading}
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="bg-transparent text-right text-sm font-medium text-zinc-900 dark:text-zinc-100 outline-none cursor-pointer"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code} className="bg-white dark:bg-zinc-950">
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between px-3.5 min-h-[44px] gap-3">
                  <span className="text-sm text-zinc-700 dark:text-zinc-300">Translate to English</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={task === "translate"}
                    disabled={loading}
                    onClick={() =>
                      setTask((prev) => (prev === "translate" ? "transcribe" : "translate"))
                    }
                    className={`ios-switch ${task === "translate" ? "is-on" : ""}`}
                  >
                    <span className="ios-switch-thumb" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Smooth Monotonic Progress */}
          {loading && (
            <div className="rounded-2xl bg-zinc-100/80 dark:bg-zinc-900/80 px-4 py-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="font-medium text-zinc-700 dark:text-zinc-300 truncate">
                  {stage || "Working…"}
                </span>
                <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100 shrink-0">
                  {phase === "downloading" ? `${progress}%` : ""}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                {phase === "downloading" ? (
                  <div
                    className="h-full bg-orange-500 rounded-full transition-all duration-300 ease-out"
                    style={{ width: `${Math.max(3, progress)}%` }}
                  />
                ) : (
                  <div className="h-full w-1/3 bg-orange-500 rounded-full animate-pulse" />
                )}
              </div>
            </div>
          )}

          {/* Primary Mobile-Friendly CTA */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleTranscribe}
              disabled={loading}
              className="flex-1 min-h-[48px] px-5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-[0.99] text-white text-[15px] font-semibold transition-all disabled:opacity-50 cursor-pointer"
            >
              {loading ? "Transcribing…" : transcript ? "Transcribe Again" : "Transcribe"}
            </button>
            {loading && (
              <button
                type="button"
                onClick={handleCancel}
                className="min-h-[48px] px-4 rounded-xl bg-zinc-100 dark:bg-zinc-900 text-sm font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>

          {/* Transcript Output Sheet */}
          {transcript && (
            <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden">
              <div className="p-2.5 border-b border-zinc-100 dark:border-zinc-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="ios-segmented grid-cols-4 w-full sm:w-auto">
                  {(
                    [
                      { id: "text", label: "Text" },
                      { id: "timestamps", label: "Sync" },
                      { id: "srt", label: "SRT" },
                      { id: "vtt", label: "VTT" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`ios-segment ${activeTab === tab.id ? "is-active" : ""}`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 px-3 h-8 rounded-full bg-zinc-100 dark:bg-zinc-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? "Copied" : "Copy"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload("txt")}
                    className="inline-flex items-center gap-1 px-2.5 h-8 rounded-full bg-zinc-100 dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer shrink-0"
                  >
                    <Download className="w-3 h-3" />
                    TXT
                  </button>
                  {chunks.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleDownload("srt")}
                        className="px-2.5 h-8 rounded-full bg-zinc-100 dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer shrink-0"
                      >
                        SRT
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownload("vtt")}
                        className="px-2.5 h-8 rounded-full bg-zinc-100 dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer shrink-0"
                      >
                        VTT
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="p-4 max-h-80 overflow-y-auto">
                {activeTab === "timestamps" && chunks.length > 0 ? (
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-900">
                    {chunks.map((chunk, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => seekTo(chunk.timestamp[0] ?? 0)}
                        className="w-full py-2.5 text-left flex items-start gap-3 active:bg-zinc-100 dark:active:bg-zinc-900 rounded-lg px-1.5 transition-colors cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1 text-xs font-mono text-orange-500 shrink-0 pt-0.5">
                          <Play className="w-2.5 h-2.5 fill-current" />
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
      )}
    </div>
  );
}
