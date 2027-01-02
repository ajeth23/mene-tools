"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import {
  Upload,
  Download,
  X,
  AlertTriangle,
  SlidersHorizontal,
  CheckCircle2,
  Captions,
} from "lucide-react";
import {
  convertVideoToAudio,
  VideoToAudioOptions,
  AudioConversionResult,
} from "@/lib/audio-converter";
import { formatShortTime } from "@/lib/audio-extract";

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export default function VideoToAudio() {
  const [file, setFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string>("");
  const [duration, setDuration] = useState<number>(0);

  const [options, setOptions] = useState<VideoToAudioOptions>({
    format: "mp3",
    bitrateKbps: 192,
    sampleRate: 44100,
    mono: false,
  });
  const [showOptions, setShowOptions] = useState(false);

  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");

  const [result, setResult] = useState<AudioConversionResult | null>(null);
  const [audioUrl, setAudioUrl] = useState<string>("");
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoUrlRef = useRef("");
  const audioUrlRef = useRef("");

  useEffect(() => {
    videoUrlRef.current = videoUrl;
  }, [videoUrl]);

  useEffect(() => {
    audioUrlRef.current = audioUrl;
  }, [audioUrl]);

  useEffect(() => {
    return () => {
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    };
  }, []);

  const handleSelectFile = (f: File) => {
    const valid =
      f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv|ogv)$/i.test(f.name);
    if (!valid) {
      setError("Use MP4, MOV, M4V, WebM, or MKV video files.");
      return;
    }

    if (videoUrl) URL.revokeObjectURL(videoUrl);
    if (audioUrl) URL.revokeObjectURL(audioUrl);

    setFile(f);
    setVideoUrl(URL.createObjectURL(f));
    setDuration(0);
    setResult(null);
    setAudioUrl("");
    setError("");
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
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setFile(null);
    setVideoUrl("");
    setDuration(0);
    setResult(null);
    setAudioUrl("");
    setError("");
    setProgress(0);
    setStage("");
  };

  const handleConvert = async () => {
    if (!file || loading) return;
    setLoading(true);
    setError("");
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioUrl("");
    setResult(null);
    setProgress(5);
    setStage("Starting…");

    try {
      const res = await convertVideoToAudio(file, options, (pct, stg) => {
        setProgress(pct);
        setStage(stg);
      });
      const url = URL.createObjectURL(res.blob);
      setResult(res);
      setAudioUrl(url);
      if (res.duration > 0) setDuration(res.duration);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to extract audio from this video."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = () => {
    if (!result || !audioUrl) return;
    const a = document.createElement("a");
    a.href = audioUrl;
    a.download = result.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="space-y-4 font-sans">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,.mp4,.mov,.m4v,.webm,.mkv,.ogv"
        onChange={handleFileInput}
        className="hidden"
        aria-label="Upload video to convert to audio"
      />

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-red-50 dark:bg-red-950/30 text-xs text-red-600 dark:text-red-400">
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
            Select video
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            MP4 · MOV · WebM · MKV → MP3 or WAV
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
                <span>Options</span>
              </button>
              <button
                type="button"
                onClick={handleReset}
                aria-label="Clear video"
                className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-900 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Video Preview */}
          <div className="rounded-2xl overflow-hidden bg-black">
            <video
              src={videoUrl}
              controls
              playsInline
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
              className="w-full max-h-[240px] sm:max-h-[280px]"
            />
          </div>

          {/* Always-visible Format Segmented Picker */}
          <div className="ios-segmented grid-cols-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => setOptions((prev) => ({ ...prev, format: "mp3" }))}
              className={`ios-segment ${options.format === "mp3" ? "is-active" : ""}`}
            >
              <span>MP3</span>
              <span className="text-[10.5px] opacity-60">{options.bitrateKbps}k</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => setOptions((prev) => ({ ...prev, format: "wav" }))}
              className={`ios-segment ${options.format === "wav" ? "is-active" : ""}`}
            >
              <span>WAV</span>
              <span className="text-[10.5px] opacity-60">Lossless</span>
            </button>
          </div>

          {/* Collapsible iOS Options Sheet */}
          {showOptions && (
            <div className="rounded-2xl bg-zinc-100/80 dark:bg-zinc-900/80 p-3.5">
              <div className="rounded-xl bg-white dark:bg-zinc-950 divide-y divide-zinc-100 dark:divide-zinc-900 overflow-hidden">
                {options.format === "mp3" && (
                  <div className="flex items-center justify-between px-3.5 min-h-[44px] gap-3">
                    <span className="text-sm text-zinc-700 dark:text-zinc-300">Bitrate</span>
                    <select
                      disabled={loading}
                      value={options.bitrateKbps}
                      onChange={(e) =>
                        setOptions((prev) => ({
                          ...prev,
                          bitrateKbps: Number(e.target.value) as VideoToAudioOptions["bitrateKbps"],
                        }))
                      }
                      className="bg-transparent text-right text-sm font-medium text-zinc-900 dark:text-zinc-100 outline-none"
                    >
                      <option value={128} className="bg-white dark:bg-zinc-950">128 kbps</option>
                      <option value={192} className="bg-white dark:bg-zinc-950">192 kbps</option>
                      <option value={320} className="bg-white dark:bg-zinc-950">320 kbps</option>
                    </select>
                  </div>
                )}

                <div className="flex items-center justify-between px-3.5 min-h-[44px] gap-3">
                  <span className="text-sm text-zinc-700 dark:text-zinc-300">Sample rate</span>
                  <select
                    disabled={loading}
                    value={options.sampleRate}
                    onChange={(e) =>
                      setOptions((prev) => ({
                        ...prev,
                        sampleRate: Number(e.target.value) as VideoToAudioOptions["sampleRate"],
                      }))
                    }
                    className="bg-transparent text-right text-sm font-medium text-zinc-900 dark:text-zinc-100 outline-none"
                  >
                    <option value={44100} className="bg-white dark:bg-zinc-950">44.1 kHz</option>
                    <option value={48000} className="bg-white dark:bg-zinc-950">48 kHz</option>
                    <option value={16000} className="bg-white dark:bg-zinc-950">16 kHz (Voice)</option>
                  </select>
                </div>

                <div className="flex items-center justify-between px-3.5 min-h-[44px] gap-3">
                  <span className="text-sm text-zinc-700 dark:text-zinc-300">Mono channel</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={options.mono}
                    disabled={loading}
                    onClick={() => setOptions((prev) => ({ ...prev, mono: !prev.mono }))}
                    className={`ios-switch ${options.mono ? "is-on" : ""}`}
                  >
                    <span className="ios-switch-thumb" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Progress */}
          {loading && (
            <div className="rounded-2xl bg-zinc-100/80 dark:bg-zinc-900/80 px-4 py-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-700 dark:text-zinc-300">{stage}</span>
                <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                  {progress}%
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-orange-500 rounded-full transition-all duration-200"
                  style={{ width: `${Math.max(4, progress)}%` }}
                />
              </div>
            </div>
          )}

          {/* Output Audio Preview */}
          {result && audioUrl && (
            <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/25 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300 truncate">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">{result.fileName}</span>
                </span>
                <span className="font-mono text-emerald-700/80 dark:text-emerald-400/80 shrink-0">
                  {formatBytes(result.blob.size)}
                </span>
              </div>
              <audio src={audioUrl} controls className="w-full h-10" />
            </div>
          )}

          {/* Primary Thumb-Friendly Actions */}
          <div className="flex items-center gap-2.5">
            {result && audioUrl ? (
              <>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="flex-1 min-h-[48px] px-5 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-[15px] font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.99] transition-all cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download {options.format.toUpperCase()}</span>
                </button>
                <button
                  type="button"
                  onClick={handleConvert}
                  disabled={loading}
                  className="min-h-[48px] px-4 rounded-xl bg-zinc-100 dark:bg-zinc-900 text-sm font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer"
                >
                  Re-run
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleConvert}
                disabled={loading}
                className="w-full min-h-[48px] px-5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-[0.99] text-white text-[15px] font-semibold transition-all disabled:opacity-50 cursor-pointer"
              >
                {loading ? "Converting…" : `Convert to ${options.format.toUpperCase()}`}
              </button>
            )}
          </div>

          {result && (
            <div className="pt-1 flex justify-end">
              <Link
                href="/media/audio-transcriber"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-orange-600 dark:text-orange-400 hover:underline"
              >
                <Captions className="w-3.5 h-3.5" />
                <span>Need text? Open Audio Transcriber</span>
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
