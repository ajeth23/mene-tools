// 100% Client-Side Audio Extraction & Compression Engine (MP3 & Lossless WAV)

export type AudioOutputFormat = "mp3" | "wav";
export type Mp3BitrateKbps = 32 | 48 | 64 | 96 | 128 | 192 | 320;
export type AudioSampleRate = 16000 | 22050 | 44100 | 48000;

export interface AudioProcessOptions {
  format: AudioOutputFormat;
  bitrateKbps: Mp3BitrateKbps;
  sampleRate: AudioSampleRate;
  mono: boolean;
  /** Optional suffix added before extension, e.g. "-compressed" */
  fileNameSuffix?: string;
}

export type VideoToAudioOptions = AudioProcessOptions;

export interface AudioConversionResult {
  blob: Blob;
  fileName: string;
  mimeType: string;
  duration: number;
  sampleRate: number;
  channels: number;
  bitrateKbps?: number;
}

/**
 * Estimates output file size in bytes from duration and encoding options.
 */
export function estimateAudioOutputBytes(
  durationSeconds: number,
  options: Pick<AudioProcessOptions, "format" | "bitrateKbps" | "sampleRate" | "mono">
): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 0;
  if (options.format === "wav") {
    const channels = options.mono ? 1 : 2;
    return Math.round(durationSeconds * options.sampleRate * channels * 2 + 44);
  }
  // MP3 frame overhead adds ~2-5% on top of nominal CBR bitrate
  return Math.round(durationSeconds * ((options.bitrateKbps * 1000) / 8) * 1.03);
}

function floatToInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

/**
 * Encodes an AudioBuffer into a lossless 16-bit PCM WAV Blob.
 */
export function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const dataLength = buffer.length * numChannels * 2;
  const totalLength = dataLength + 44;

  const ab = new ArrayBuffer(totalLength);
  const view = new DataView(ab);
  let pos = 0;

  const writeU16 = (v: number) => {
    view.setUint16(pos, v, true);
    pos += 2;
  };
  const writeU32 = (v: number) => {
    view.setUint32(pos, v, true);
    pos += 4;
  };

  writeU32(0x46464952); // RIFF
  writeU32(totalLength - 8);
  writeU32(0x45564157); // WAVE
  writeU32(0x20746d66); // fmt
  writeU32(16); // PCM chunk size
  writeU16(1); // PCM format
  writeU16(numChannels);
  writeU32(sampleRate);
  writeU32(sampleRate * numChannels * 2); // byte rate
  writeU16(numChannels * 2); // block align
  writeU16(16); // bits per sample
  writeU32(0x61746164); // data
  writeU32(dataLength);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(pos, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      pos += 2;
    }
  }

  return new Blob([ab], { type: "audio/wav" });
}

/**
 * Encodes an AudioBuffer into an MP3 Blob locally using @breezystack/lamejs.
 */
async function encodeAudioBufferToMp3(
  buffer: AudioBuffer,
  bitrateKbps: number,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const lame = await import("@breezystack/lamejs");
  const Mp3Encoder =
    lame.Mp3Encoder ||
    (lame as unknown as { default?: { Mp3Encoder?: typeof lame.Mp3Encoder } }).default
      ?.Mp3Encoder;
  if (!Mp3Encoder) {
    throw new Error("MP3 encoder unavailable in this browser. Try WAV output.");
  }

  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const encoder = new Mp3Encoder(numChannels, sampleRate, bitrateKbps);

  const left = floatToInt16(buffer.getChannelData(0));
  const right = numChannels > 1 ? floatToInt16(buffer.getChannelData(1)) : undefined;

  const mp3Chunks: Uint8Array[] = [];
  const blockSize = 1152 * 16;
  const totalSamples = left.length;

  for (let i = 0; i < totalSamples; i += blockSize) {
    const leftSlice = left.subarray(i, i + blockSize);
    const encoded =
      numChannels > 1 && right
        ? encoder.encodeBuffer(leftSlice, right.subarray(i, i + blockSize))
        : encoder.encodeBuffer(leftSlice);

    if (encoded.length > 0) {
      mp3Chunks.push(new Uint8Array(encoded));
    }

    if (onProgress && totalSamples > 0) {
      const pct = Math.min(96, 40 + Math.round((i / totalSamples) * 56));
      onProgress(pct);
    }

    // Yield briefly so mobile browsers stay responsive during encoding
    if (i > 0 && i % (blockSize * 8) === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Chunks.push(new Uint8Array(flushed));
  }

  const blobParts: ArrayBuffer[] = mp3Chunks.map((chunk) => {
    const ab = new ArrayBuffer(chunk.byteLength);
    new Uint8Array(ab).set(chunk);
    return ab;
  });

  return new Blob(blobParts, { type: "audio/mpeg" });
}

/**
 * Decodes audio from any browser-supported video or audio file and encodes it to MP3 or WAV.
 */
export async function convertMediaToAudio(
  file: File,
  options: AudioProcessOptions,
  onProgress?: (percent: number, stage: string) => void
): Promise<AudioConversionResult> {
  const isAudioInput = file.type.startsWith("audio/");
  onProgress?.(10, isAudioInput ? "Reading audio…" : "Reading video…");
  const arrayBuffer = await file.arrayBuffer();

  onProgress?.(22, "Decoding audio track…");
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();

  // MPEG-2 MP3 (16/22.05 kHz) caps at 160 kbps; bump to 44.1 kHz for >= 192 kbps
  const safeSampleRate: AudioSampleRate =
    options.format === "mp3" && options.bitrateKbps > 160 && options.sampleRate < 32000
      ? 44100
      : options.sampleRate;

  let rendered: AudioBuffer;
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const targetChannels = options.mono ? 1 : Math.min(2, decoded.numberOfChannels);

    if (decoded.sampleRate === safeSampleRate && decoded.numberOfChannels === targetChannels) {
      rendered = decoded;
    } else {
      onProgress?.(32, "Resampling audio…");
      const frameCount = Math.max(1, Math.ceil(decoded.duration * safeSampleRate));
      const offline = new OfflineAudioContext(targetChannels, frameCount, safeSampleRate);
      const src = offline.createBufferSource();
      src.buffer = decoded;
      src.connect(offline.destination);
      src.start(0);
      rendered = await offline.startRendering();
    }
  } catch {
    throw new Error(
      isAudioInput
        ? "Could not decode this audio file. Try MP3, WAV, M4A, OGG, or FLAC."
        : "Could not decode audio from this video. Make sure it has a browser-supported audio track (MP4/AAC, WebM/Opus, MOV)."
    );
  } finally {
    if (ctx.state !== "closed") {
      ctx.close().catch(() => {});
    }
  }

  const baseName = file.name.substring(0, file.name.lastIndexOf(".")) || file.name;
  const suffix = options.fileNameSuffix || "";
  let blob: Blob;
  let ext: string;
  let mimeType: string;

  if (options.format === "mp3") {
    onProgress?.(40, `Compressing MP3 (${options.bitrateKbps} kbps)…`);
    blob = await encodeAudioBufferToMp3(rendered, options.bitrateKbps, (pct) => {
      onProgress?.(pct, `Compressing MP3 (${options.bitrateKbps} kbps)…`);
    });
    ext = "mp3";
    mimeType = "audio/mpeg";
  } else {
    onProgress?.(70, "Writing WAV…");
    blob = encodeAudioBufferToWav(rendered);
    ext = "wav";
    mimeType = "audio/wav";
  }

  onProgress?.(100, "Done");

  return {
    blob,
    fileName: `${baseName}${suffix}.${ext}`,
    mimeType,
    duration: rendered.duration,
    sampleRate: rendered.sampleRate,
    channels: rendered.numberOfChannels,
    bitrateKbps: options.format === "mp3" ? options.bitrateKbps : undefined,
  };
}

export const convertVideoToAudio = convertMediaToAudio;
