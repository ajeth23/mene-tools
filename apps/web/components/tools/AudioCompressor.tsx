"use client";

import { useState, useRef, useEffect } from "react";
import {
  Upload,
  Download,
  X,
  AlertTriangle,
  SlidersHorizontal,
  CheckCircle2,
} from "lucide-react";
import {
  convertMediaToAudio,
  estimateAudioOutputBytes,
  AudioProcessOptions,
  AudioConversionResult,
  Mp3BitrateKbps,
  AudioSampleRate,
} from "@/lib/audio-converter";
import { formatShortTime } from "@/lib/audio-extract";

type CompressPresetId = "ultra" | "compact" | "balanced";

const COMPRESS_PRESETS: Record<
  CompressPresetId,
  {
    label: string;
    sublabel: string;
    options: Pick<AudioProcessOptions, "format" | "bitrateKbps" | "sampleRate" | "mono">;
  }
> = {
  ultra: {
    label: "Ultra Small",
    sublabel: "32 kbps",
    options: { format: "mp3", bitrateKbps: 32, sampleRate: 22050, mono: true },
  },
  compact: {
    label: "Compact",
    sublabel: "64 kbps",
    options: { format: "mp3", bitrateKbps: 64, sampleRate: 22050, mono: true },
  },
  balanced: {
    label: "Balanced",
    sublabel: "96 kbps",
    options: { format: "mp3", bitrateKbps: 96, sampleRate: 44100, mono: false },
  },
};

const COMPRESS_BITRATES: Mp3BitrateKbps[] = [32, 48, 64, 96, 128, 192];

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export default function AudioCompressor() {
  const [file, setFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState("");
  const [duration, setDuration] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const [preset, setPreset] = useState<CompressPresetId>("compact");
  const [options, setOptions] = useState<AudioProcessOptions>({
    ...COMPRESS_PRESETS.compact.options,
    fileNameSuffix: "-compressed",
  });
  const [showOptions, setShowOptions] = useState(false);

  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");

  const [result, setResult] = useState<AudioConversionResult | null>(null);
  const [outputUrl, setOutputUrl] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      if (outputUrl) URL.revokeObjectURL(outputUrl);
    };
  }, [sourceUrl, outputUrl]);

  const handleSelectFile = (selected: File) => {
    const ext = selected.name.split(".").pop()?.toLowerCase() || "";
    const isAudio =
      selected.type.startsWith("audio/") ||
      ["mp3", "wav", "m4a", "ogg", "flac", "aac", "opus", "webm"].includes(ext);

    if (!isAudio) {
      setError("Please select an audio file (MP3, WAV, M4A, OGG, FLAC).");
      return;
    }

    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    if (outputUrl) URL.revokeObjectURL(outputUrl);

    setFile(selected);
    setSourceUrl(URL.createObjectURL(selected));
    setDuration(0);
    setResult(null);
    setOutputUrl("");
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
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    if (outputUrl) URL.revokeObjectURL(outputUrl);
    setFile(null);
    setSourceUrl("");
    setOutputUrl("");
    setResult(null);
    setDuration(0);
    setError("");
    setProgress(0);
    setStage("");
  };

  const applyPreset = (nextPreset: CompressPresetId) => {
    setPreset(nextPreset);
    setOptions({
      ...COMPRESS_PRESETS[nextPreset].options,
      fileNameSuffix: "-compressed",
    });
    setResult(null);
  };

  const handleCompress = async () => {
    if (!file || loading) return;
    setLoading(true);
    setError("");
    setProgress(5);
    setStage("Starting…");
    setResult(null);
    if (outputUrl) {
      URL.revokeObjectURL(outputUrl);
      setOutputUrl("");
    }

    try {
      const compressed = await convertMediaToAudio(file, options, (pct, nextStage) => {
        setProgress(pct);
        setStage(nextStage);
      });
      setResult(compressed);
      setOutputUrl(URL.createObjectURL(compressed.blob));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not compress this audio file.");
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = () => {
    if (!result || !outputUrl) return;
    const a = document.createElement("a");
    a.href = outputUrl;
    a.download = result.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const estimatedBytes = duration > 0 ? estimateAudioOutputBytes(duration, options) : 0;
  const savedPct =
    file && result && file.size > 0
      ? Math.round(((file.size - result.blob.size) / file.size) * 100)
      : null;
  const estSavedPct =
    file && estimatedBytes > 0 && file.size > 0
      ? Math.round(((file.size - estimatedBytes) / file.size) * 100)
      : null;

  return (
    <div className="space-y-4 font-sans">
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac,.opus"
        onChange={handleFileInput}
        className="hidden"
        aria-label="Select audio file"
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
            Select audio
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            MP3 · WAV · M4A · OGG · FLAC → Compact MP3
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
                aria-label="Clear audio"
                className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-900 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Original Audio Preview */}
          <div className="rounded-2xl bg-zinc-100/80 dark:bg-zinc-900/80 p-3.5">
            <audio
              src={sourceUrl}
              controls
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
              className="w-full h-10"
            />
          </div>

          {/* Always-visible 3-way Compression Picker */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-1 text-xs">
              <span className="font-medium text-zinc-500 dark:text-zinc-400">Compression</span>
              {estimatedBytes > 0 && (
                <span className="font-mono text-zinc-500 dark:text-zinc-400">
                  Est. ~{formatBytes(estimatedBytes)}
                  {estSavedPct !== null && estSavedPct > 0 ? ` (−${estSavedPct}%)` : ""}
                </span>
              )}
            </div>
            <div className="ios-segmented grid-cols-3">
              {(Object.keys(COMPRESS_PRESETS) as CompressPresetId[]).map((key) => {
                const item = COMPRESS_PRESETS[key];
                const active = preset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={loading}
                    onClick={() => applyPreset(key)}
                    className={`ios-segment flex-col py-1.5 leading-tight ${
                      active ? "is-active" : ""
                    }`}
                  >
                    <span>{item.label}</span>
                    <span className="text-[10px] font-mono opacity-65">{item.sublabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Collapsible Fine-Tuning Sheet */}
          {showOptions && (
            <div className="rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/70 dark:border-zinc-800/80 p-3.5 space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-0.5 text-xs">
                  <span className="text-zinc-500 dark:text-zinc-400 font-medium">Bitrate</span>
                  <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                    {options.bitrateKbps} kbps
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {COMPRESS_BITRATES.map((br) => (
                    <button
                      key={br}
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setOptions((prev) => ({
                          ...prev,
                          bitrateKbps: br,
                          sampleRate:
                            br > 160 && prev.sampleRate < 32000 ? 44100 : prev.sampleRate,
                        }));
                        setResult(null);
                      }}
                      className={`h-8 rounded-lg text-[11px] font-mono font-medium transition-colors cursor-pointer ${
                        options.bitrateKbps === br
                          ? "bg-zinc-900 dark:bg-white text-white dark:text-zinc-950"
                          : "bg-white dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400"
                      }`}
                    >
                      {br}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200/60 dark:border-zinc-800/80 divide-y divide-zinc-100 dark:divide-zinc-900">
                <div className="flex items-center justify-between px-3.5 min-h-[44px] gap-3">
                  <label
                    htmlFor="ac-rate"
                    className="text-sm text-zinc-700 dark:text-zinc-300"
                  >
                    Sample rate
                  </label>
                  <select
                    id="ac-rate"
                    disabled={loading}
                    value={options.sampleRate}
                    onChange={(e) => {
                      setOptions((prev) => ({
                        ...prev,
                        sampleRate: Number(e.target.value) as AudioSampleRate,
                      }));
                      setResult(null);
                    }}
                    className="bg-transparent text-right text-sm font-medium text-zinc-900 dark:text-zinc-100 outline-none"
                  >
                    <option value={16000} className="bg-white dark:bg-zinc-950">
                      16 kHz (Voice)
                    </option>
                    <option value={22050} className="bg-white dark:bg-zinc-950">
                      22.05 kHz (Compact)
                    </option>
                    <option value={44100} className="bg-white dark:bg-zinc-950">
                      44.1 kHz (Standard)
                    </option>
                    <option value={48000} className="bg-white dark:bg-zinc-950">
                      48 kHz (Studio)
                    </option>
                  </select>
                </div>

                <div className="flex items-center justify-between px-3.5 min-h-[44px] gap-3">
                  <span className="text-sm text-zinc-700 dark:text-zinc-300">Mono channel</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={options.mono}
                    disabled={loading}
                    onClick={() => {
                      setOptions((prev) => ({ ...prev, mono: !prev.mono }));
                      setResult(null);
                    }}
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

          {/* Compressed Output Preview + Savings */}
          {result && outputUrl && (
            <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/25 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300 truncate">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">{result.fileName}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono shrink-0">
                  <span className="text-emerald-700/70 dark:text-emerald-400/70">
                    {formatBytes(file.size)} → {formatBytes(result.blob.size)}
                  </span>
                  {savedPct !== null && savedPct > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-semibold">
                      −{savedPct}%
                    </span>
                  )}
                </span>
              </div>
              {savedPct !== null && savedPct <= 0 && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  Original file is already smaller than {options.bitrateKbps} kbps. Try Ultra Small
                  (32 kbps) for further reduction.
                </p>
              )}
              <audio src={outputUrl} controls className="w-full h-10" />
            </div>
          )}

          {/* Primary Action */}
          <div className="flex items-center gap-2.5">
            {result && outputUrl ? (
              <>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="flex-1 min-h-[48px] px-5 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-[15px] font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.99] transition-all cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download MP3</span>
                </button>
                <button
                  type="button"
                  onClick={handleCompress}
                  disabled={loading}
                  className="min-h-[48px] px-4 rounded-xl bg-zinc-100 dark:bg-zinc-900 text-sm font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer"
                >
                  Re-run
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleCompress}
                disabled={loading}
                className="w-full min-h-[48px] px-5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-[0.99] text-white text-[15px] font-semibold transition-all disabled:opacity-50 cursor-pointer"
              >
                {loading ? "Compressing…" : `Compress (${options.bitrateKbps} kbps)`}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
