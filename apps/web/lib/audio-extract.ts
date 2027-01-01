// Client-side 16 kHz mono PCM audio extractor & subtitle formatters (SRT / WebVTT)

export interface TranscriptChunk {
  text: string;
  timestamp: [number, number | null];
}

export const WHISPER_SAMPLE_RATE = 16000;

/**
 * Decodes any browser-supported video or audio file into a 16 kHz mono Float32Array
 * suitable for local Whisper speech recognition.
 */
export async function extractAudio16kMono(file: File): Promise<{
  audio: Float32Array;
  duration: number;
}> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

  const audioCtx = new AudioCtx({ sampleRate: WHISPER_SAMPLE_RATE });
  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    const duration = decoded.duration;

    // Resample to 16 kHz mono if browser ignored the sampleRate hint or audio is stereo
    if (decoded.sampleRate === WHISPER_SAMPLE_RATE && decoded.numberOfChannels === 1) {
      return {
        audio: new Float32Array(decoded.getChannelData(0)),
        duration,
      };
    }

    const frameCount = Math.ceil(duration * WHISPER_SAMPLE_RATE);
    const offlineCtx = new OfflineAudioContext(1, frameCount, WHISPER_SAMPLE_RATE);
    const source = offlineCtx.createBufferSource();
    source.buffer = decoded;
    source.connect(offlineCtx.destination);
    source.start(0);

    const rendered = await offlineCtx.startRendering();
    return {
      audio: new Float32Array(rendered.getChannelData(0)),
      duration,
    };
  } finally {
    if (audioCtx.state !== "closed") {
      audioCtx.close().catch(() => {});
    }
  }
}

export function formatShortTime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "00:00";
  const totalSec = Math.floor(seconds);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatSubtitleTime(seconds: number, separator: "," | "."): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}${separator}${String(Math.min(999, ms)).padStart(3, "0")}`;
}

export function chunksToSrt(chunks: TranscriptChunk[], totalDuration = 0): string {
  return chunks
    .map((chunk, idx) => {
      const start = chunk.timestamp[0] ?? 0;
      const nextStart = chunks[idx + 1]?.timestamp[0];
      const end =
        chunk.timestamp[1] ??
        (typeof nextStart === "number" ? nextStart : Math.max(start + 2, totalDuration));
      return `${idx + 1}\n${formatSubtitleTime(start, ",")} --> ${formatSubtitleTime(end, ",")}\n${chunk.text.trim()}\n`;
    })
    .join("\n");
}

export function chunksToVtt(chunks: TranscriptChunk[], totalDuration = 0): string {
  const body = chunks
    .map((chunk, idx) => {
      const start = chunk.timestamp[0] ?? 0;
      const nextStart = chunks[idx + 1]?.timestamp[0];
      const end =
        chunk.timestamp[1] ??
        (typeof nextStart === "number" ? nextStart : Math.max(start + 2, totalDuration));
      return `${formatSubtitleTime(start, ".")} --> ${formatSubtitleTime(end, ".")}\n${chunk.text.trim()}\n`;
    })
    .join("\n");

  return `WEBVTT\n\n${body}`;
}
