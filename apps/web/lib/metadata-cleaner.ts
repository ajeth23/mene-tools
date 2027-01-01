// 100% Client-Side Local Metadata Inspector & Cleaner Engine (Images & Video)
// Supports binary parsing & lossless stripping for JPEG, PNG, WebP, GIF, MP4/MOV/M4V, and WebM/MKV,
// plus deep pixel/frame re-encoding in browser memory with zero network uploads.

export type MediaKind = "image" | "video" | "unknown";

export type MediaFormat =
  | "JPEG"
  | "PNG"
  | "WebP"
  | "GIF"
  | "MP4/MOV"
  | "WebM/MKV"
  | "Other";

export type FindingCategory = "ai" | "privacy" | "container" | "color";
export type FindingSeverity = "high" | "medium" | "low";

export interface MetadataFinding {
  id: string;
  category: FindingCategory;
  severity: FindingSeverity;
  source: string;
  key: string;
  value: string;
  bytes?: number;
}

export interface InspectionSummary {
  aiCount: number;
  privacyCount: number;
  containerCount: number;
  colorCount: number;
  totalMetadataBytes: number;
  hasC2PA: boolean;
  hasAiPrompt: boolean;
  hasExif: boolean;
  hasXmp: boolean;
  hasGps: boolean;
}

export interface MetadataInspectionReport {
  fileName: string;
  mediaKind: MediaKind;
  format: MediaFormat;
  fileSize: number;
  sha256: string;
  findings: MetadataFinding[];
  summary: InspectionSummary;
}

export interface ImageCleanOptions {
  mode: "deep" | "lossless";
  outputFormat: "original" | "png" | "jpeg" | "webp";
  quality: number; // 0.6 - 1.0
  keepColorProfile: boolean;
  subtlePixelNormalize: boolean;
  neutralFilename: boolean;
}

export interface VideoCleanOptions {
  mode: "lossless" | "reencode";
  zeroTimestamps: boolean;
  preserveAudio: boolean;
  bitrateMbps: number; // 2.5 | 5 | 8
  subtlePixelNormalize: boolean;
  neutralFilename: boolean;
}

export interface CleanResult {
  blob: Blob;
  fileName: string;
  mimeType: string;
  methodUsed: string;
  beforeReport: MetadataInspectionReport;
  afterReport: MetadataInspectionReport;
  notes: string[];
}

// Known AI / provenance signature patterns
const AI_SIGNATURE_REGEX =
  /(stable\s*diffusion|automatic1111|comfyui|midjourney|dall-?e|openai|sora|firefly|novelai|invokeai|flux\.?1?|imagen|veo\b|runway|kling|luma\s*dream|pika\s*labs|hailuo|minimax|trainedalgorithmicmedia|compositewithtrainedalgorithmicmedia|c2pa|content\s*credentials|jumbf|digitalsourcetype|synthid|ai[-_\s]generated|negative\s*prompt|cfg\s*scale|sampler:|steps:\s*\d|checkpoint|loras?)/i;

const C2PA_REGEX = /(c2pa|jumbf|content\s*credentials|cabx|d8fec3d6)/i;

const AI_CHUNK_KEYS = new Set([
  "parameters",
  "prompt",
  "workflow",
  "sd-metadata",
  "invokeai_metadata",
  "dream",
  "generation_time",
  "comment",
  "software",
  "source",
  "description",
  "xml:com.adobe.xmp",
]);

const textDecoderUtf8 = new TextDecoder("utf-8", { fatal: false });
const textDecoderLatin1 = new TextDecoder("latin1", { fatal: false });

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function readUint16(data: Uint8Array, offset: number, littleEndian = false): number {
  if (offset + 2 > data.length) return 0;
  return littleEndian
    ? data[offset] | (data[offset + 1] << 8)
    : (data[offset] << 8) | data[offset + 1];
}

function readUint32(data: Uint8Array, offset: number, littleEndian = false): number {
  if (offset + 4 > data.length) return 0;
  if (littleEndian) {
    return (
      (data[offset] |
        (data[offset + 1] << 8) |
        (data[offset + 2] << 16) |
        (data[offset + 3] << 24)) >>>
      0
    );
  }
  return (
    ((data[offset] << 24) |
      (data[offset + 1] << 16) |
      (data[offset + 2] << 8) |
      data[offset + 3]) >>>
    0
  );
}

function writeUint32BE(data: Uint8Array, offset: number, value: number): void {
  data[offset] = (value >>> 24) & 0xff;
  data[offset + 1] = (value >>> 16) & 0xff;
  data[offset + 2] = (value >>> 8) & 0xff;
  data[offset + 3] = value & 0xff;
}

function writeUint32LE(data: Uint8Array, offset: number, value: number): void {
  data[offset] = value & 0xff;
  data[offset + 1] = (value >>> 8) & 0xff;
  data[offset + 2] = (value >>> 16) & 0xff;
  data[offset + 3] = (value >>> 24) & 0xff;
}

function readFourCC(data: Uint8Array, offset: number): string {
  if (offset + 4 > data.length) return "";
  return String.fromCharCode(
    data[offset],
    data[offset + 1],
    data[offset + 2],
    data[offset + 3]
  );
}

function isPrintableFourCC(code: string): boolean {
  if (code.length !== 4) return false;
  for (let i = 0; i < 4; i++) {
    const c = code.charCodeAt(i);
    // Allow printable ASCII plus Apple QuickTime copyright byte (0xA9)
    if (!((c >= 32 && c <= 126) || c === 0xa9)) return false;
  }
  return true;
}

function sanitizePreview(str: string, maxLen = 180): string {
  const clean = str.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]+/g, " ").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen)}… (${clean.length.toLocaleString()} chars)`;
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

export async function computeSha256(bytes: Uint8Array): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    try {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const hash = await crypto.subtle.digest("SHA-256", copy);
      return bytesToHex(new Uint8Array(hash));
    } catch {
      // Fallback below
    }
  }
  // Lightweight deterministic fallback hash if subtle crypto unavailable (e.g. non-secure HTTP context)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= bytes[i] + ((i & 0xff) << 3);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

export function detectFormat(bytes: Uint8Array, mimeType = "", fileName = ""): {
  mediaKind: MediaKind;
  format: MediaFormat;
} {
  // JPEG
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return { mediaKind: "image", format: "JPEG" };
  }
  // PNG
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { mediaKind: "image", format: "PNG" };
  }
  // WebP
  if (
    bytes.length >= 12 &&
    readFourCC(bytes, 0) === "RIFF" &&
    readFourCC(bytes, 8) === "WEBP"
  ) {
    return { mediaKind: "image", format: "WebP" };
  }
  // GIF
  if (
    bytes.length >= 6 &&
    (readFourCC(bytes, 0) === "GIF8")
  ) {
    return { mediaKind: "image", format: "GIF" };
  }
  // MP4 / MOV / M4V (ISOBMFF)
  if (bytes.length >= 12) {
    const boxType = readFourCC(bytes, 4);
    if (
      boxType === "ftyp" ||
      boxType === "moov" ||
      boxType === "mdat" ||
      boxType === "wide" ||
      boxType === "free"
    ) {
      return { mediaKind: "video", format: "MP4/MOV" };
    }
  }
  // WebM / MKV (EBML)
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return { mediaKind: "video", format: "WebM/MKV" };
  }

  const lowerName = fileName.toLowerCase();
  if (mimeType.startsWith("image/") || /\.(jpg|jpeg|png|webp|gif|bmp|avif|ico)$/.test(lowerName)) {
    return { mediaKind: "image", format: "Other" };
  }
  if (mimeType.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv|ogv|avi)$/.test(lowerName)) {
    return { mediaKind: "video", format: "Other" };
  }
  return { mediaKind: "unknown", format: "Other" };
}

// --- EXIF (TIFF IFD) Parser ---
const EXIF_TAG_NAMES: Record<number, { name: string; category: FindingCategory; severity: FindingSeverity }> = {
  0x010e: { name: "ImageDescription", category: "privacy", severity: "medium" },
  0x010f: { name: "Camera Make", category: "privacy", severity: "medium" },
  0x0110: { name: "Camera Model", category: "privacy", severity: "medium" },
  0x0131: { name: "Software / Generator", category: "container", severity: "medium" },
  0x0132: { name: "DateTime", category: "privacy", severity: "medium" },
  0x013b: { name: "Artist / Author", category: "privacy", severity: "high" },
  0x8298: { name: "Copyright", category: "privacy", severity: "medium" },
  0x9003: { name: "DateTimeOriginal", category: "privacy", severity: "medium" },
  0x9004: { name: "DateTimeDigitized", category: "privacy", severity: "low" },
  0x9286: { name: "UserComment", category: "privacy", severity: "high" },
  0xa431: { name: "BodySerialNumber", category: "privacy", severity: "high" },
  0xa434: { name: "LensModel", category: "privacy", severity: "low" },
};

function parseTiffExif(tiffBytes: Uint8Array, sourceLabel: string, findings: MetadataFinding[]): void {
  if (tiffBytes.length < 8) return;
  const bo0 = tiffBytes[0];
  const bo1 = tiffBytes[1];
  const littleEndian = bo0 === 0x49 && bo1 === 0x49; // "II"
  const bigEndian = bo0 === 0x4d && bo1 === 0x4d; // "MM"
  if (!littleEndian && !bigEndian) return;

  const magic = readUint16(tiffBytes, 2, littleEndian);
  if (magic !== 42) return;

  const visitedOffsets = new Set<number>();

  const parseIfd = (ifdOffset: number) => {
    if (ifdOffset <= 0 || ifdOffset + 2 > tiffBytes.length || visitedOffsets.has(ifdOffset)) return;
    visitedOffsets.add(ifdOffset);

    const entryCount = readUint16(tiffBytes, ifdOffset, littleEndian);
    const maxEntries = Math.min(entryCount, 128);

    for (let i = 0; i < maxEntries; i++) {
      const entryOffset = ifdOffset + 2 + i * 12;
      if (entryOffset + 12 > tiffBytes.length) break;

      const tag = readUint16(tiffBytes, entryOffset, littleEndian);
      const type = readUint16(tiffBytes, entryOffset + 2, littleEndian);
      const count = readUint32(tiffBytes, entryOffset + 4, littleEndian);

      // Sub-IFD pointers
      if (tag === 0x8769) {
        const subOffset = readUint32(tiffBytes, entryOffset + 8, littleEndian);
        parseIfd(subOffset);
        continue;
      }
      if (tag === 0x8825) {
        findings.push({
          id: `exif-gps-${findings.length}`,
          category: "privacy",
          severity: "high",
          source: sourceLabel,
          key: "GPS Location IFD",
          value: "Embedded geolocation coordinates detected",
        });
        continue;
      }

      const tagMeta = EXIF_TAG_NAMES[tag];
      if (!tagMeta) continue;

      // ASCII (type 2) or Undefined UserComment (type 7)
      if ((type === 2 || type === 7) && count > 0 && count < 65536) {
        let valueOffset = entryOffset + 8;
        if (count > 4) {
          valueOffset = readUint32(tiffBytes, entryOffset + 8, littleEndian);
        }
        if (valueOffset + count <= tiffBytes.length) {
          let rawBytes = tiffBytes.subarray(valueOffset, valueOffset + count);
          // Strip EXIF UserComment 8-byte charset prefix (e.g. "ASCII\0\0\0", "UNICODE\0")
          if (tag === 0x9286 && rawBytes.length > 8) {
            const prefix = textDecoderLatin1.decode(rawBytes.subarray(0, 8));
            if (prefix.startsWith("ASCII") || prefix.startsWith("UNICODE")) {
              rawBytes = rawBytes.subarray(8);
            }
          }
          const decoded = sanitizePreview(textDecoderUtf8.decode(rawBytes));
          if (decoded) {
            const isAi = AI_SIGNATURE_REGEX.test(decoded);
            findings.push({
              id: `exif-${tag.toString(16)}-${findings.length}`,
              category: isAi ? "ai" : tagMeta.category,
              severity: isAi ? "high" : tagMeta.severity,
              source: sourceLabel,
              key: tagMeta.name,
              value: decoded,
              bytes: count,
            });
          }
        }
      }
    }
  };

  const firstIfdOffset = readUint32(tiffBytes, 4, littleEndian);
  parseIfd(firstIfdOffset);
}

function parseXmpString(xmpText: string, sourceLabel: string, findings: MetadataFinding[], totalBytes: number): void {
  const isAi = AI_SIGNATURE_REGEX.test(xmpText);
  const isC2pa = C2PA_REGEX.test(xmpText);

  const interestingPatterns: Array<{ label: string; regex: RegExp; category: FindingCategory; severity: FindingSeverity }> = [
    {
      label: "DigitalSourceType (IPTC/AI)",
      regex: /DigitalSourceType[=">\s]+([^<"]+)</i,
      category: "ai",
      severity: "high",
    },
    {
      label: "DigitalSourceType Attribute",
      regex: /DigitalSourceType="([^"]+)"/i,
      category: "ai",
      severity: "high",
    },
    {
      label: "CreatorTool",
      regex: /(?:xmp:CreatorTool|CreatorTool)[=">\s]+([^<"]+)[<"]/i,
      category: isAi ? "ai" : "container",
      severity: isAi ? "high" : "medium",
    },
    {
      label: "Photoshop Credit",
      regex: /photoshop:Credit[=">\s]+([^<"]+)[<"]/i,
      category: isAi ? "ai" : "privacy",
      severity: "high",
    },
    {
      label: "Creator / Author",
      regex: /<dc:creator>[\s\S]*?<rdf:li[^>]*>([^<]+)<\/rdf:li>/i,
      category: "privacy",
      severity: "high",
    },
    {
      label: "Description / Prompt",
      regex: /<dc:description>[\s\S]*?<rdf:li[^>]*>([^<]+)<\/rdf:li>/i,
      category: isAi ? "ai" : "privacy",
      severity: isAi ? "high" : "medium",
    },
  ];

  let addedSpecific = false;
  for (const pat of interestingPatterns) {
    const m = xmpText.match(pat.regex);
    if (m && m[1]?.trim()) {
      addedSpecific = true;
      const val = sanitizePreview(m[1]);
      findings.push({
        id: `xmp-${pat.label}-${findings.length}`,
        category: AI_SIGNATURE_REGEX.test(val) ? "ai" : pat.category,
        severity: AI_SIGNATURE_REGEX.test(val) ? "high" : pat.severity,
        source: sourceLabel,
        key: pat.label,
        value: val,
      });
    }
  }

  if (isC2pa) {
    findings.push({
      id: `xmp-c2pa-${findings.length}`,
      category: "ai",
      severity: "high",
      source: sourceLabel,
      key: "C2PA / Content Credentials Reference",
      value: "Embedded C2PA provenance namespace detected in XMP packet",
      bytes: totalBytes,
    });
    addedSpecific = true;
  }

  if (!addedSpecific) {
    findings.push({
      id: `xmp-generic-${findings.length}`,
      category: isAi ? "ai" : "privacy",
      severity: isAi ? "high" : "medium",
      source: sourceLabel,
      key: isAi ? "XMP Packet (AI Markers)" : "XMP Metadata Packet",
      value: sanitizePreview(xmpText, 140) || `${totalBytes.toLocaleString()} bytes of XMP XML`,
      bytes: totalBytes,
    });
  }
}

async function tryInflateZlib(compressed: Uint8Array): Promise<string | null> {
  if (typeof DecompressionStream === "undefined") return null;
  try {
    const ds = new DecompressionStream("deflate");
    const writer = ds.writable.getWriter();
    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    writer.write(copy).catch(() => {});
    writer.close().catch(() => {});
    const response = new Response(ds.readable);
    const buf = await response.arrayBuffer();
    return textDecoderUtf8.decode(buf);
  } catch {
    return null;
  }
}

// --- PNG Inspector ---
async function inspectPng(bytes: Uint8Array, findings: MetadataFinding[]): Promise<number> {
  let metaBytes = 0;
  let offset = 8;

  while (offset + 12 <= bytes.length) {
    const length = readUint32(bytes, offset);
    const type = readFourCC(bytes, offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) break;

    const payload = bytes.subarray(dataStart, dataEnd);
    const chunkTotal = 12 + length;

    if (type === "tEXt") {
      metaBytes += chunkTotal;
      const nul = payload.indexOf(0);
      const key = nul >= 0 ? textDecoderLatin1.decode(payload.subarray(0, nul)) : "tEXt";
      const val = nul >= 0 ? textDecoderLatin1.decode(payload.subarray(nul + 1)) : textDecoderLatin1.decode(payload);
      const lowerKey = key.toLowerCase();
      const isAi = AI_CHUNK_KEYS.has(lowerKey) || AI_SIGNATURE_REGEX.test(val) || AI_SIGNATURE_REGEX.test(key);
      findings.push({
        id: `png-text-${findings.length}`,
        category: isAi ? "ai" : "container",
        severity: isAi ? "high" : "medium",
        source: "PNG tEXt",
        key: key || "Text Chunk",
        value: sanitizePreview(val),
        bytes: chunkTotal,
      });
    } else if (type === "iTXt") {
      metaBytes += chunkTotal;
      const nul = payload.indexOf(0);
      const key = nul >= 0 ? textDecoderLatin1.decode(payload.subarray(0, nul)) : "iTXt";
      const compFlag = nul >= 0 && nul + 1 < payload.length ? payload[nul + 1] : 0;
      let cursor = nul + 3;
      const langEnd = payload.indexOf(0, cursor);
      cursor = langEnd >= 0 ? langEnd + 1 : cursor;
      const transEnd = payload.indexOf(0, cursor);
      cursor = transEnd >= 0 ? transEnd + 1 : cursor;

      const textBytes = payload.subarray(cursor);
      let decoded = "";
      if (compFlag === 1) {
        decoded = (await tryInflateZlib(textBytes)) || `[Compressed iTXt payload: ${textBytes.length} bytes]`;
      } else {
        decoded = textDecoderUtf8.decode(textBytes);
      }

      if (key.toLowerCase().includes("xmp")) {
        parseXmpString(decoded, "PNG iTXt (XMP)", findings, chunkTotal);
      } else {
        const isAi = AI_CHUNK_KEYS.has(key.toLowerCase()) || AI_SIGNATURE_REGEX.test(decoded);
        findings.push({
          id: `png-itxt-${findings.length}`,
          category: isAi ? "ai" : "container",
          severity: isAi ? "high" : "medium",
          source: "PNG iTXt",
          key,
          value: sanitizePreview(decoded),
          bytes: chunkTotal,
        });
      }
    } else if (type === "zTXt") {
      metaBytes += chunkTotal;
      const nul = payload.indexOf(0);
      const key = nul >= 0 ? textDecoderLatin1.decode(payload.subarray(0, nul)) : "zTXt";
      const compBytes = nul >= 0 ? payload.subarray(nul + 2) : new Uint8Array();
      const decoded = (await tryInflateZlib(compBytes)) || `[Compressed zTXt: ${compBytes.length} bytes]`;
      const isAi = AI_CHUNK_KEYS.has(key.toLowerCase()) || AI_SIGNATURE_REGEX.test(decoded);
      findings.push({
        id: `png-ztxt-${findings.length}`,
        category: isAi ? "ai" : "container",
        severity: isAi ? "high" : "medium",
        source: "PNG zTXt",
        key,
        value: sanitizePreview(decoded),
        bytes: chunkTotal,
      });
    } else if (type === "caBX") {
      metaBytes += chunkTotal;
      findings.push({
        id: `png-cabx-${findings.length}`,
        category: "ai",
        severity: "high",
        source: "PNG caBX (C2PA)",
        key: "C2PA Content Credentials Manifest",
        value: `Cryptographic provenance manifest (${chunkTotal.toLocaleString()} bytes)`,
        bytes: chunkTotal,
      });
    } else if (type === "eXIf") {
      metaBytes += chunkTotal;
      const beforeCount = findings.length;
      parseTiffExif(payload, "PNG eXIf", findings);
      if (findings.length === beforeCount) {
        findings.push({
          id: `png-exif-${findings.length}`,
          category: "privacy",
          severity: "medium",
          source: "PNG eXIf",
          key: "Embedded EXIF Block",
          value: `${length.toLocaleString()} bytes of EXIF data`,
          bytes: chunkTotal,
        });
      }
    } else if (type === "tIME" && length >= 7) {
      metaBytes += chunkTotal;
      const year = readUint16(payload, 0);
      const month = String(payload[2]).padStart(2, "0");
      const day = String(payload[3]).padStart(2, "0");
      const hr = String(payload[4]).padStart(2, "0");
      const min = String(payload[5]).padStart(2, "0");
      const sec = String(payload[6]).padStart(2, "0");
      findings.push({
        id: `png-time-${findings.length}`,
        category: "container",
        severity: "low",
        source: "PNG tIME",
        key: "Last Modified Timestamp",
        value: `${year}-${month}-${day} ${hr}:${min}:${sec} UTC`,
        bytes: chunkTotal,
      });
    } else if (type === "iCCP") {
      metaBytes += chunkTotal;
      const nul = payload.indexOf(0);
      const profileName = nul > 0 ? textDecoderLatin1.decode(payload.subarray(0, nul)) : "Embedded ICC Profile";
      findings.push({
        id: `png-iccp-${findings.length}`,
        category: "color",
        severity: "low",
        source: "PNG iCCP",
        key: "ICC Color Profile",
        value: `${sanitizePreview(profileName, 60)} (${length.toLocaleString()} bytes)`,
        bytes: chunkTotal,
      });
    }

    offset = dataEnd + 4;
    if (type === "IEND") {
      if (offset < bytes.length) {
        const trailing = bytes.length - offset;
        metaBytes += trailing;
        findings.push({
          id: `png-trailing-${findings.length}`,
          category: "container",
          severity: "medium",
          source: "PNG Trailing Data",
          key: "Hidden Post-IEND Bytes",
          value: `${trailing.toLocaleString()} trailing bytes appended after image end`,
          bytes: trailing,
        });
      }
      break;
    }
  }

  return metaBytes;
}

// --- JPEG Inspector ---
function inspectJpeg(bytes: Uint8Array, findings: MetadataFinding[]): number {
  let metaBytes = 0;
  let offset = 2;

  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) break;
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) break;
    const marker = bytes[offset];
    offset++;

    // EOI or SOS
    if (marker === 0xd9) break;
    if (marker === 0xda) {
      // Scan for trailing data after EOI
      for (let i = bytes.length - 2; i >= offset; i--) {
        if (bytes[i] === 0xff && bytes[i + 1] === 0xd9) {
          const trailing = bytes.length - (i + 2);
          if (trailing > 0) {
            metaBytes += trailing;
            findings.push({
              id: `jpeg-trailing-${findings.length}`,
              category: "container",
              severity: "medium",
              source: "JPEG Trailing Data",
              key: "Post-EOI Payload",
              value: `${trailing.toLocaleString()} trailing bytes after end-of-image marker`,
              bytes: trailing,
            });
          }
          break;
        }
      }
      break;
    }

    // Standalone markers without length
    if ((marker >= 0xd0 && marker <= 0xd8) || marker === 0x01) {
      continue;
    }

    if (offset + 2 > bytes.length) break;
    const segLen = readUint16(bytes, offset);
    if (segLen < 2 || offset + segLen > bytes.length) break;
    const payload = bytes.subarray(offset + 2, offset + segLen);
    const totalSeg = segLen + 2;

    if (marker === 0xe1) {
      // APP1: EXIF or XMP
      metaBytes += totalSeg;
      const head6 = textDecoderLatin1.decode(payload.subarray(0, 6));
      if (head6 === "Exif\x00\x00") {
        const before = findings.length;
        parseTiffExif(payload.subarray(6), "JPEG APP1 (EXIF)", findings);
        if (findings.length === before) {
          findings.push({
            id: `jpeg-exif-${findings.length}`,
            category: "privacy",
            severity: "medium",
            source: "JPEG APP1 (EXIF)",
            key: "EXIF Header Block",
            value: `${segLen.toLocaleString()} bytes of camera/device metadata`,
            bytes: totalSeg,
          });
        }
      } else {
        const xmpText = textDecoderUtf8.decode(payload);
        if (xmpText.includes("ns.adobe.com/xap") || xmpText.includes("xmpmeta")) {
          parseXmpString(xmpText, "JPEG APP1 (XMP)", findings, totalSeg);
        } else {
          findings.push({
            id: `jpeg-app1-${findings.length}`,
            category: AI_SIGNATURE_REGEX.test(xmpText) ? "ai" : "container",
            severity: "medium",
            source: "JPEG APP1",
            key: "Custom APP1 Metadata",
            value: sanitizePreview(xmpText),
            bytes: totalSeg,
          });
        }
      }
    } else if (marker === 0xe2) {
      // APP2: ICC Profile / MPF
      const header = textDecoderLatin1.decode(payload.subarray(0, 12));
      if (header.startsWith("ICC_PROFILE")) {
        metaBytes += totalSeg;
        if (!findings.some((f) => f.source === "JPEG APP2 (ICC)")) {
          findings.push({
            id: `jpeg-icc-${findings.length}`,
            category: "color",
            severity: "low",
            source: "JPEG APP2 (ICC)",
            key: "ICC Color Profile",
            value: `Embedded color profile segment`,
            bytes: totalSeg,
          });
        }
      } else {
        metaBytes += totalSeg;
        findings.push({
          id: `jpeg-app2-${findings.length}`,
          category: "container",
          severity: "low",
          source: "JPEG APP2",
          key: "APP2 Extension Segment",
          value: sanitizePreview(header) || `${segLen} bytes`,
          bytes: totalSeg,
        });
      }
    } else if (marker === 0xeb) {
      // APP11: JUMBF / C2PA Content Credentials
      metaBytes += totalSeg;
      const snippet = textDecoderLatin1.decode(payload.subarray(0, Math.min(payload.length, 512)));
      const isC2pa = C2PA_REGEX.test(snippet) || snippet.includes("jumb");
      if (!findings.some((f) => f.source === "JPEG APP11 (C2PA/JUMBF)")) {
        findings.push({
          id: `jpeg-c2pa-${findings.length}`,
          category: isC2pa ? "ai" : "container",
          severity: isC2pa ? "high" : "medium",
          source: "JPEG APP11 (C2PA/JUMBF)",
          key: isC2pa ? "C2PA / JUMBF Content Credentials" : "APP11 Extension Segment",
          value: isC2pa
            ? "Embedded cryptographic AI/provenance manifest detected"
            : `${segLen.toLocaleString()} bytes`,
          bytes: totalSeg,
        });
      }
    } else if (marker === 0xed) {
      // APP13: IPTC / Photoshop IRB
      metaBytes += totalSeg;
      const text = textDecoderLatin1.decode(payload.subarray(0, Math.min(payload.length, 256)));
      findings.push({
        id: `jpeg-iptc-${findings.length}`,
        category: AI_SIGNATURE_REGEX.test(text) ? "ai" : "privacy",
        severity: "medium",
        source: "JPEG APP13 (IPTC/Photoshop)",
        key: "IPTC / Adobe IRB Metadata",
        value: `${segLen.toLocaleString()} bytes of editor/author tags`,
        bytes: totalSeg,
      });
    } else if (marker === 0xfe) {
      // COM: Comment
      metaBytes += totalSeg;
      const comment = textDecoderUtf8.decode(payload);
      const isAi = AI_SIGNATURE_REGEX.test(comment);
      findings.push({
        id: `jpeg-com-${findings.length}`,
        category: isAi ? "ai" : "container",
        severity: isAi ? "high" : "medium",
        source: "JPEG COM",
        key: isAi ? "AI Generator Comment" : "JPEG Comment",
        value: sanitizePreview(comment),
        bytes: totalSeg,
      });
    } else if (marker >= 0xe3 && marker <= 0xef && marker !== 0xee) {
      metaBytes += totalSeg;
      findings.push({
        id: `jpeg-app-${marker}-${findings.length}`,
        category: "container",
        severity: "low",
        source: `JPEG APP${marker - 0xe0}`,
        key: "Application Metadata Segment",
        value: `${segLen.toLocaleString()} bytes`,
        bytes: totalSeg,
      });
    }

    offset += segLen;
  }

  return metaBytes;
}

// --- WebP Inspector ---
function inspectWebp(bytes: Uint8Array, findings: MetadataFinding[]): number {
  let metaBytes = 0;
  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const fourCC = readFourCC(bytes, offset);
    const size = readUint32(bytes, offset + 4, true);
    const dataStart = offset + 8;
    const dataEnd = Math.min(bytes.length, dataStart + size);
    const payload = bytes.subarray(dataStart, dataEnd);
    const paddedChunkSize = 8 + size + (size % 2);

    if (fourCC === "EXIF") {
      metaBytes += paddedChunkSize;
      const tiffStart =
        payload.length >= 6 && textDecoderLatin1.decode(payload.subarray(0, 6)) === "Exif\x00\x00"
          ? 6
          : 0;
      const before = findings.length;
      parseTiffExif(payload.subarray(tiffStart), "WebP EXIF", findings);
      if (findings.length === before) {
        findings.push({
          id: `webp-exif-${findings.length}`,
          category: "privacy",
          severity: "medium",
          source: "WebP EXIF",
          key: "Embedded EXIF Chunk",
          value: `${size.toLocaleString()} bytes`,
          bytes: paddedChunkSize,
        });
      }
    } else if (fourCC === "XMP ") {
      metaBytes += paddedChunkSize;
      parseXmpString(textDecoderUtf8.decode(payload), "WebP XMP", findings, paddedChunkSize);
    } else if (fourCC === "ICCP") {
      metaBytes += paddedChunkSize;
      findings.push({
        id: `webp-iccp-${findings.length}`,
        category: "color",
        severity: "low",
        source: "WebP ICCP",
        key: "ICC Color Profile",
        value: `${size.toLocaleString()} bytes`,
        bytes: paddedChunkSize,
      });
    }

    offset += paddedChunkSize;
    if (paddedChunkSize <= 8) break;
  }

  return metaBytes;
}

// --- GIF Inspector ---
function inspectGif(bytes: Uint8Array, findings: MetadataFinding[]): number {
  let metaBytes = 0;
  const text = textDecoderLatin1.decode(bytes.subarray(0, Math.min(bytes.length, 262144)));
  const xmpIdx = text.indexOf("XMP DataXMP");
  if (xmpIdx !== -1) {
    metaBytes += 1024;
    parseXmpString(text.slice(xmpIdx, xmpIdx + 8192), "GIF Application Ext (XMP)", findings, 1024);
  }
  // Scan for GIF Comment Extension (21 FE)
  for (let i = 13; i < Math.min(bytes.length - 4, 262144); i++) {
    if (bytes[i] === 0x21 && bytes[i + 1] === 0xfe) {
      const len = bytes[i + 2];
      if (len > 0 && i + 3 + len <= bytes.length) {
        const comment = textDecoderUtf8.decode(bytes.subarray(i + 3, i + 3 + len));
        if (comment.trim().length > 2) {
          metaBytes += len + 4;
          findings.push({
            id: `gif-com-${findings.length}`,
            category: AI_SIGNATURE_REGEX.test(comment) ? "ai" : "container",
            severity: AI_SIGNATURE_REGEX.test(comment) ? "high" : "low",
            source: "GIF Comment Ext",
            key: "Embedded Comment",
            value: sanitizePreview(comment),
            bytes: len + 4,
          });
        }
      }
    }
  }
  return metaBytes;
}

// --- MP4 / MOV (ISOBMFF) Inspector ---
const XMP_UUID_HEX = "be7acfcb97a942e89c71999491e3afac";
const C2PA_UUID_HEX = "d8fec3d61b0e483c92975828877ec481";

const ITUNES_TAG_LABELS: Record<string, { label: string; category: FindingCategory; severity: FindingSeverity }> = {
  "\xa9too": { label: "Encoder / Software", category: "container", severity: "medium" },
  "\xa9cmt": { label: "Comment / Prompt", category: "privacy", severity: "high" },
  "\xa9nam": { label: "Title", category: "container", severity: "low" },
  "\xa9ART": { label: "Artist / Creator", category: "privacy", severity: "high" },
  "\xa9day": { label: "Creation Date Tag", category: "privacy", severity: "medium" },
  "\xa9mak": { label: "Device Make", category: "privacy", severity: "high" },
  "\xa9mod": { label: "Device Model", category: "privacy", severity: "high" },
  "\xa9swr": { label: "Software Version", category: "container", severity: "medium" },
  "\xa9xyz": { label: "GPS Coordinates", category: "privacy", severity: "high" },
  desc: { label: "Description", category: "privacy", severity: "medium" },
  cprt: { label: "Copyright", category: "privacy", severity: "medium" },
};

function macEpochToIso(seconds: number): string | null {
  if (!seconds || seconds < 1000000) return null;
  const unixMs = (seconds - 2082844800) * 1000;
  const d = new Date(unixMs);
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1970 || d.getUTCFullYear() > 2100) {
    return null;
  }
  return d.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

function getMetaChildOffset(bytes: Uint8Array, start: number, end: number): number {
  // ISO BMFF `meta` is a FullBox (+4 version/flags), QuickTime `meta` may start directly with child boxes
  if (start + 12 <= end) {
    const directType = readFourCC(bytes, start + 4);
    const directSize = readUint32(bytes, start);
    if (
      directSize >= 8 &&
      start + directSize <= end &&
      (directType === "hdlr" || directType === "keys" || directType === "ilst")
    ) {
      return start;
    }
  }
  return start + 4;
}

function inspectMp4Boxes(
  bytes: Uint8Array,
  start: number,
  end: number,
  path: string,
  findings: MetadataFinding[],
  depth = 0
): number {
  if (depth > 8) return 0;
  let metaBytes = 0;
  let offset = start;

  while (offset + 8 <= end) {
    let boxSize = readUint32(bytes, offset);
    const boxType = readFourCC(bytes, offset + 4);
    let headerSize = 8;

    if (boxSize === 1 && offset + 16 <= end) {
      const hi = readUint32(bytes, offset + 8);
      const lo = readUint32(bytes, offset + 12);
      boxSize = hi * 0x100000000 + lo;
      headerSize = 16;
    } else if (boxSize === 0) {
      boxSize = end - offset;
    }

    if (boxSize < headerSize || offset + boxSize > end) break;

    const payloadStart = offset + headerSize;
    const boxEnd = offset + boxSize;
    const fullPath = path ? `${path}/${boxType}` : boxType;

    if (boxType === "moov" || boxType === "trak" || boxType === "mdia") {
      metaBytes += inspectMp4Boxes(bytes, payloadStart, boxEnd, fullPath, findings, depth + 1);
    } else if (boxType === "udta") {
      metaBytes += boxSize;
      const before = findings.length;
      inspectMp4Boxes(bytes, payloadStart, boxEnd, fullPath, findings, depth + 1);
      if (findings.length === before && boxSize > 8) {
        const snippet = sanitizePreview(textDecoderUtf8.decode(bytes.subarray(payloadStart, Math.min(boxEnd, payloadStart + 512))));
        findings.push({
          id: `mp4-udta-${findings.length}`,
          category: AI_SIGNATURE_REGEX.test(snippet) ? "ai" : "container",
          severity: AI_SIGNATURE_REGEX.test(snippet) ? "high" : "medium",
          source: `MP4 ${fullPath}`,
          key: "User Data Atom (udta)",
          value: snippet || `${boxSize.toLocaleString()} bytes`,
          bytes: boxSize,
        });
      }
    } else if (boxType === "meta") {
      if (!path.includes("udta")) metaBytes += boxSize;
      const childStart = getMetaChildOffset(bytes, payloadStart, boxEnd);
      const before = findings.length;
      inspectMp4Boxes(bytes, childStart, boxEnd, fullPath, findings, depth + 1);
      if (findings.length === before && boxSize > 12) {
        const rawText = sanitizePreview(textDecoderUtf8.decode(bytes.subarray(childStart, Math.min(boxEnd, childStart + 1024))));
        findings.push({
          id: `mp4-meta-${findings.length}`,
          category: AI_SIGNATURE_REGEX.test(rawText) ? "ai" : "container",
          severity: AI_SIGNATURE_REGEX.test(rawText) ? "high" : "medium",
          source: `MP4 ${fullPath}`,
          key: "Metadata Atom (meta)",
          value: rawText || `${boxSize.toLocaleString()} bytes`,
          bytes: boxSize,
        });
      }
    } else if (boxType === "ilst") {
      // Parse iTunes / QuickTime metadata items
      let cursor = payloadStart;
      while (cursor + 8 <= boxEnd) {
        const itemSize = readUint32(bytes, cursor);
        const itemKey = readFourCC(bytes, cursor + 4);
        if (itemSize < 8 || cursor + itemSize > boxEnd) break;

        // Extract text from nested `data` atom (or raw payload)
        let valueText = "";
        const itemPayload = bytes.subarray(cursor + 8, cursor + itemSize);
        const dataIdx = itemPayload.indexOf(0x64); // 'd'
        if (
          dataIdx >= 0 &&
          dataIdx + 12 <= itemPayload.length &&
          readFourCC(itemPayload, dataIdx) === "data"
        ) {
          valueText = sanitizePreview(textDecoderUtf8.decode(itemPayload.subarray(dataIdx + 12)));
        } else {
          valueText = sanitizePreview(textDecoderUtf8.decode(itemPayload));
        }

        const tagInfo = ITUNES_TAG_LABELS[itemKey];
        const isAi = AI_SIGNATURE_REGEX.test(valueText) || C2PA_REGEX.test(valueText);
        if (valueText) {
          findings.push({
            id: `mp4-ilst-${findings.length}`,
            category: isAi ? "ai" : tagInfo?.category || "container",
            severity: isAi ? "high" : tagInfo?.severity || "medium",
            source: `MP4 ${fullPath}`,
            key: tagInfo?.label || `Tag (${itemKey.replace(/[^\x20-\x7E]/g, "?")})`,
            value: valueText,
            bytes: itemSize,
          });
        }

        cursor += itemSize;
      }
    } else if (boxType === "keys") {
      // QuickTime mdta metadata keys (com.apple.quicktime.*, com.openai.*, etc.)
      const text = textDecoderUtf8.decode(bytes.subarray(payloadStart, Math.min(boxEnd, payloadStart + 2048)));
      const matches = text.match(/[a-z]{2,}\.[a-z0-9_.-]{3,}/gi);
      if (matches?.length) {
        const unique = Array.from(new Set(matches)).slice(0, 8).join(", ");
        const isAi = AI_SIGNATURE_REGEX.test(unique);
        findings.push({
          id: `mp4-keys-${findings.length}`,
          category: isAi ? "ai" : "privacy",
          severity: isAi ? "high" : "medium",
          source: `MP4 ${fullPath}`,
          key: "QuickTime Metadata Keys",
          value: sanitizePreview(unique),
          bytes: boxSize,
        });
      }
    } else if (boxType === "uuid" && boxSize >= 24) {
      metaBytes += boxSize;
      const uuidHex = bytesToHex(bytes.subarray(payloadStart, payloadStart + 16));
      const bodyBytes = bytes.subarray(payloadStart + 16, Math.min(boxEnd, payloadStart + 16 + 4096));
      const bodyText = textDecoderUtf8.decode(bodyBytes);

      if (uuidHex === C2PA_UUID_HEX || C2PA_REGEX.test(bodyText)) {
        findings.push({
          id: `mp4-c2pa-${findings.length}`,
          category: "ai",
          severity: "high",
          source: `MP4 uuid (C2PA/JUMBF)`,
          key: "C2PA Video Content Credentials",
          value: `Embedded cryptographic provenance box (${boxSize.toLocaleString()} bytes)`,
          bytes: boxSize,
        });
      } else if (uuidHex === XMP_UUID_HEX || bodyText.includes("xmpmeta")) {
        parseXmpString(bodyText, "MP4 uuid (XMP)", findings, boxSize);
      } else {
        findings.push({
          id: `mp4-uuid-${findings.length}`,
          category: AI_SIGNATURE_REGEX.test(bodyText) ? "ai" : "container",
          severity: AI_SIGNATURE_REGEX.test(bodyText) ? "high" : "medium",
          source: `MP4 uuid`,
          key: `Custom UUID Box (${uuidHex.slice(0, 12)}…)`,
          value: sanitizePreview(bodyText) || `${boxSize.toLocaleString()} bytes`,
          bytes: boxSize,
        });
      }
    } else if ((boxType === "mvhd" || boxType === "tkhd" || boxType === "mdhd") && payloadStart + 12 <= boxEnd) {
      const version = bytes[payloadStart];
      let creationTime = 0;
      if (version === 0 && payloadStart + 12 <= boxEnd) {
        creationTime = readUint32(bytes, payloadStart + 4);
      } else if (version === 1 && payloadStart + 20 <= boxEnd) {
        const hi = readUint32(bytes, payloadStart + 4);
        const lo = readUint32(bytes, payloadStart + 8);
        creationTime = hi * 0x100000000 + lo;
      }
      const iso = macEpochToIso(creationTime);
      if (iso && !findings.some((f) => f.key === "Container Creation Timestamp")) {
        findings.push({
          id: `mp4-ts-${findings.length}`,
          category: "container",
          severity: "low",
          source: `MP4 ${fullPath}`,
          key: "Container Creation Timestamp",
          value: iso,
          bytes: 8,
        });
      }
    } else if (ITUNES_TAG_LABELS[boxType]) {
      const info = ITUNES_TAG_LABELS[boxType];
      const val = sanitizePreview(textDecoderUtf8.decode(bytes.subarray(payloadStart + 4, boxEnd)));
      if (val) {
        const isAi = AI_SIGNATURE_REGEX.test(val);
        findings.push({
          id: `mp4-qt-${findings.length}`,
          category: isAi ? "ai" : info.category,
          severity: isAi ? "high" : info.severity,
          source: `MP4 ${fullPath}`,
          key: info.label,
          value: val,
          bytes: boxSize,
        });
      }
    }

    offset = boxEnd;
  }

  return metaBytes;
}

// --- WebM / MKV (EBML) Inspector ---
function readEbmlVint(bytes: Uint8Array, offset: number): { value: number; length: number } | null {
  if (offset >= bytes.length) return null;
  const first = bytes[offset];
  if (first === 0) return null;
  let mask = 0x80;
  let length = 1;
  while (length <= 8 && (first & mask) === 0) {
    mask >>= 1;
    length++;
  }
  if (length > 8 || offset + length > bytes.length) return null;
  let value = first & ~mask;
  for (let i = 1; i < length; i++) {
    value = value * 256 + bytes[offset + i];
  }
  return { value, length };
}

function inspectWebm(bytes: Uint8Array, findings: MetadataFinding[]): number {
  let metaBytes = 0;
  // Scan first 256 KB and last 64 KB (where Info and Tags live in Matroska/WebM)
  const scanLimit = Math.min(bytes.length, 262144);
  const tagIds: Array<{ b0: number; b1: number; label: string; category: FindingCategory; severity: FindingSeverity }> = [
    { b0: 0x4d, b1: 0x80, label: "MuxingApp", category: "container", severity: "medium" },
    { b0: 0x57, b1: 0x41, label: "WritingApp", category: "container", severity: "medium" },
    { b0: 0x7b, b1: 0xa9, label: "Segment Title", category: "privacy", severity: "medium" },
    { b0: 0x45, b1: 0xa3, label: "Tag Name", category: "container", severity: "low" },
    { b0: 0x44, b1: 0x87, label: "Tag Value", category: "privacy", severity: "medium" },
  ];

  const seen = new Set<string>();

  const scanRange = (start: number, end: number) => {
    for (let i = start; i < end - 4; i++) {
      for (const t of tagIds) {
        if (bytes[i] === t.b0 && bytes[i + 1] === t.b1) {
          const vint = readEbmlVint(bytes, i + 2);
          if (!vint || vint.value <= 0 || vint.value > 512) continue;
          const strStart = i + 2 + vint.length;
          const strEnd = strStart + vint.value;
          if (strEnd > end) continue;
          const raw = textDecoderUtf8.decode(bytes.subarray(strStart, strEnd));
          // Validate mostly printable string to avoid false positives in compressed video data
          if (!/^[\x20-\x7E\t\r\n]+$/.test(raw)) continue;
          const clean = sanitizePreview(raw, 120);
          const dedupKey = `${t.label}:${clean}`;
          if (clean.length >= 2 && !seen.has(dedupKey)) {
            seen.add(dedupKey);
            metaBytes += 2 + vint.length + vint.value;
            const isAi = AI_SIGNATURE_REGEX.test(clean);
            findings.push({
              id: `webm-${t.label}-${findings.length}`,
              category: isAi ? "ai" : t.category,
              severity: isAi ? "high" : t.severity,
              source: "WebM/MKV EBML",
              key: t.label,
              value: clean,
              bytes: 2 + vint.length + vint.value,
            });
          }
        }
      }
    }
  };

  scanRange(0, scanLimit);
  if (bytes.length > scanLimit) {
    scanRange(Math.max(scanLimit, bytes.length - 65536), bytes.length);
  }

  return metaBytes;
}

export async function inspectMediaMetadata(
  file: Blob,
  fileName = "media"
): Promise<MetadataInspectionReport> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const { mediaKind, format } = detectFormat(bytes, file.type, fileName);
  const sha256 = await computeSha256(bytes);

  const findings: MetadataFinding[] = [];
  let totalMetadataBytes = 0;

  if (format === "PNG") {
    totalMetadataBytes = await inspectPng(bytes, findings);
  } else if (format === "JPEG") {
    totalMetadataBytes = inspectJpeg(bytes, findings);
  } else if (format === "WebP") {
    totalMetadataBytes = inspectWebp(bytes, findings);
  } else if (format === "GIF") {
    totalMetadataBytes = inspectGif(bytes, findings);
  } else if (format === "MP4/MOV") {
    totalMetadataBytes = inspectMp4Boxes(bytes, 0, bytes.length, "", findings);
  } else if (format === "WebM/MKV") {
    totalMetadataBytes = inspectWebm(bytes, findings);
  }

  const aiCount = findings.filter((f) => f.category === "ai").length;
  const privacyCount = findings.filter((f) => f.category === "privacy").length;
  const containerCount = findings.filter((f) => f.category === "container").length;
  const colorCount = findings.filter((f) => f.category === "color").length;

  const hasC2PA = findings.some(
    (f) => C2PA_REGEX.test(f.source) || C2PA_REGEX.test(f.key) || C2PA_REGEX.test(f.value)
  );
  const hasAiPrompt = findings.some(
    (f) =>
      f.category === "ai" &&
      /(parameters|prompt|workflow|comment|description|generator|digitalsourcetype)/i.test(
        `${f.key} ${f.value}`
      )
  );
  const hasExif = findings.some((f) => /exif/i.test(f.source));
  const hasXmp = findings.some((f) => /xmp/i.test(f.source));
  const hasGps = findings.some((f) => /gps/i.test(f.key));

  return {
    fileName,
    mediaKind,
    format,
    fileSize: bytes.length,
    sha256,
    findings,
    summary: {
      aiCount,
      privacyCount,
      containerCount,
      colorCount,
      totalMetadataBytes,
      hasC2PA,
      hasAiPrompt,
      hasExif,
      hasXmp,
      hasGps,
    },
  };
}

// =============================================================================
// LOSSLESS BINARY STRIPPERS (Zero pixel re-encoding)
// =============================================================================

export function stripPngLossless(bytes: Uint8Array, keepColorProfile: boolean): Uint8Array {
  if (bytes.length < 8) return bytes;
  const keepChunks = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "acTL", "fcTL", "fdAT"]);
  if (keepColorProfile) {
    keepChunks.add("sRGB");
    keepChunks.add("gAMA");
    keepChunks.add("cHRM");
    keepChunks.add("iCCP");
  }

  const outChunks: Uint8Array[] = [bytes.subarray(0, 8)];
  let offset = 8;

  while (offset + 12 <= bytes.length) {
    const length = readUint32(bytes, offset);
    const type = readFourCC(bytes, offset + 4);
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > bytes.length) break;

    if (keepChunks.has(type)) {
      outChunks.push(bytes.subarray(offset, chunkEnd));
    }

    offset = chunkEnd;
    if (type === "IEND") break;
  }

  return concatUint8Arrays(outChunks);
}

export function stripJpegLossless(bytes: Uint8Array, keepColorProfile: boolean): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;

  const outChunks: Uint8Array[] = [bytes.subarray(0, 2)];
  let offset = 2;

  while (offset + 2 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      outChunks.push(bytes.subarray(offset));
      break;
    }

    const markerStart = offset;
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) break;
    const marker = bytes[offset];
    offset++;

    // EOI
    if (marker === 0xd9) {
      outChunks.push(new Uint8Array([0xff, 0xd9]));
      break;
    }

    // SOS: copy scan data cleanly up to exact EOI (strip trailing bytes after EOI)
    if (marker === 0xda) {
      let eoiEnd = bytes.length;
      for (let i = bytes.length - 2; i >= offset; i--) {
        if (bytes[i] === 0xff && bytes[i + 1] === 0xd9) {
          eoiEnd = i + 2;
          break;
        }
      }
      outChunks.push(bytes.subarray(markerStart, eoiEnd));
      break;
    }

    // Standalone markers
    if ((marker >= 0xd0 && marker <= 0xd8) || marker === 0x01) {
      outChunks.push(bytes.subarray(markerStart, offset));
      continue;
    }

    if (offset + 2 > bytes.length) break;
    const segLen = readUint16(bytes, offset);
    const segEnd = offset + segLen;
    if (segLen < 2 || segEnd > bytes.length) break;

    let shouldKeep = true;

    if (marker === 0xfe) {
      // COM comment -> strip
      shouldKeep = false;
    } else if (marker >= 0xe1 && marker <= 0xef) {
      // APP1..APP15
      if (marker === 0xee) {
        // Keep Adobe APP14 color transform marker so CMYK/YCCK JPEGs don't break
        shouldKeep = true;
      } else if (marker === 0xe2 && keepColorProfile) {
        const header = textDecoderLatin1.decode(bytes.subarray(offset + 2, Math.min(segEnd, offset + 14)));
        shouldKeep = header.startsWith("ICC_PROFILE");
      } else {
        // Strip APP1 (EXIF/XMP), APP11 (C2PA/JUMBF), APP13 (IPTC), etc.
        shouldKeep = false;
      }
    }

    if (shouldKeep) {
      outChunks.push(bytes.subarray(markerStart, segEnd));
    }

    offset = segEnd;
  }

  return concatUint8Arrays(outChunks);
}

export function stripWebpLossless(bytes: Uint8Array, keepColorProfile: boolean): Uint8Array {
  if (
    bytes.length < 12 ||
    readFourCC(bytes, 0) !== "RIFF" ||
    readFourCC(bytes, 8) !== "WEBP"
  ) {
    return bytes;
  }

  const keptChunks: Uint8Array[] = [];
  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const fourCC = readFourCC(bytes, offset);
    const size = readUint32(bytes, offset + 4, true);
    const paddedSize = 8 + size + (size % 2);
    const end = Math.min(bytes.length, offset + paddedSize);

    const drop =
      fourCC === "EXIF" ||
      fourCC === "XMP " ||
      (fourCC === "ICCP" && !keepColorProfile);

    if (!drop) {
      const chunkCopy = new Uint8Array(bytes.subarray(offset, end));
      // Update VP8X flags so players don't look for stripped EXIF/XMP/ICCP chunks
      if (fourCC === "VP8X" && chunkCopy.length >= 9) {
        chunkCopy[8] &= ~0x08; // clear EXIF bit
        chunkCopy[8] &= ~0x04; // clear XMP bit
        if (!keepColorProfile) {
          chunkCopy[8] &= ~0x20; // clear ICCP bit
        }
      }
      keptChunks.push(chunkCopy);
    }

    offset += paddedSize;
    if (paddedSize <= 8) break;
  }

  let bodySize = 4; // "WEBP"
  for (const c of keptChunks) bodySize += c.length;

  const header = new Uint8Array(12);
  header.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  writeUint32LE(header, 4, bodySize);
  header.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP

  return concatUint8Arrays([header, ...keptChunks]);
}

// --- MP4 / MOV Lossless Container Stripper ---
// Safely removes udta, meta, and uuid metadata boxes, zeroes mvhd/tkhd/mdhd timestamps,
// and adjusts stco/co64 chunk offsets (or zero-fills in-place as `free` for fragmented MP4s).

interface Mp4BoxNode {
  type: string;
  start: number;
  end: number;
  headerSize: number;
  size: number;
}

function parseTopLevelBoxes(bytes: Uint8Array, start: number, end: number): Mp4BoxNode[] {
  const boxes: Mp4BoxNode[] = [];
  let offset = start;
  while (offset + 8 <= end) {
    let size = readUint32(bytes, offset);
    const type = readFourCC(bytes, offset + 4);
    let headerSize = 8;
    if (size === 1 && offset + 16 <= end) {
      const hi = readUint32(bytes, offset + 8);
      const lo = readUint32(bytes, offset + 12);
      size = hi * 0x100000000 + lo;
      headerSize = 16;
    } else if (size === 0) {
      size = end - offset;
    }
    if (size < headerSize || offset + size > end || !isPrintableFourCC(type)) break;
    boxes.push({ type, start: offset, end: offset + size, headerSize, size });
    offset += size;
  }
  return boxes;
}

function containsBoxType(bytes: Uint8Array, start: number, end: number, target: string, depth = 0): boolean {
  if (depth > 6) return false;
  const boxes = parseTopLevelBoxes(bytes, start, end);
  for (const b of boxes) {
    if (b.type === target) return true;
    if (b.type === "moov" || b.type === "trak" || b.type === "mdia" || b.type === "minf" || b.type === "stbl") {
      if (containsBoxType(bytes, b.start + b.headerSize, b.end, target, depth + 1)) return true;
    }
  }
  return false;
}

function zeroTimestampsInBox(boxBytes: Uint8Array, headerSize: number): void {
  const payload = headerSize;
  if (payload + 12 > boxBytes.length) return;
  const version = boxBytes[payload];
  if (version === 0 && payload + 12 <= boxBytes.length) {
    // creation_time (4 bytes) + modification_time (4 bytes)
    boxBytes.fill(0, payload + 4, payload + 12);
  } else if (version === 1 && payload + 20 <= boxBytes.length) {
    // creation_time (8 bytes) + modification_time (8 bytes)
    boxBytes.fill(0, payload + 4, payload + 20);
  }
}

function rebuildContainerBox(
  bytes: Uint8Array,
  box: Mp4BoxNode,
  zeroTimestamps: boolean,
  depth = 0
): Uint8Array {
  const children = parseTopLevelBoxes(bytes, box.start + box.headerSize, box.end);
  const rebuiltChildren: Uint8Array[] = [];

  for (const child of children) {
    // Drop metadata atoms cleanly
    if (child.type === "udta" || child.type === "meta" || child.type === "uuid") {
      continue;
    }

    if (
      depth < 5 &&
      (child.type === "moov" || child.type === "trak" || child.type === "mdia")
    ) {
      rebuiltChildren.push(rebuildContainerBox(bytes, child, zeroTimestamps, depth + 1));
    } else {
      const copy = new Uint8Array(bytes.subarray(child.start, child.end));
      if (
        zeroTimestamps &&
        (child.type === "mvhd" || child.type === "tkhd" || child.type === "mdhd")
      ) {
        zeroTimestampsInBox(copy, child.headerSize);
      }
      rebuiltChildren.push(copy);
    }
  }

  let bodyLen = 0;
  for (const c of rebuiltChildren) bodyLen += c.length;
  const totalSize = 8 + bodyLen;

  const header = new Uint8Array(8);
  writeUint32BE(header, 0, totalSize);
  for (let i = 0; i < 4; i++) header[4 + i] = box.type.charCodeAt(i);

  return concatUint8Arrays([header, ...rebuiltChildren]);
}

function patchChunkOffsetsInMoov(moovBytes: Uint8Array, delta: number): void {
  if (delta === 0) return;

  const walk = (start: number, end: number, depth: number) => {
    if (depth > 8) return;
    const boxes = parseTopLevelBoxes(moovBytes, start, end);
    for (const b of boxes) {
      if (b.type === "stco") {
        const entryCountOffset = b.start + b.headerSize + 4;
        if (entryCountOffset + 4 <= b.end) {
          const count = readUint32(moovBytes, entryCountOffset);
          for (let i = 0; i < count; i++) {
            const pos = entryCountOffset + 4 + i * 4;
            if (pos + 4 > b.end) break;
            const orig = readUint32(moovBytes, pos);
            const updated = orig + delta;
            if (updated >= 0) {
              writeUint32BE(moovBytes, pos, updated);
            }
          }
        }
      } else if (b.type === "co64") {
        const entryCountOffset = b.start + b.headerSize + 4;
        if (entryCountOffset + 4 <= b.end) {
          const count = readUint32(moovBytes, entryCountOffset);
          for (let i = 0; i < count; i++) {
            const pos = entryCountOffset + 4 + i * 8;
            if (pos + 8 > b.end) break;
            const hi = readUint32(moovBytes, pos);
            const lo = readUint32(moovBytes, pos + 4);
            const orig = hi * 0x100000000 + lo;
            const updated = orig + delta;
            if (updated >= 0) {
              const nextHi = Math.floor(updated / 0x100000000);
              const nextLo = updated >>> 0;
              writeUint32BE(moovBytes, pos, nextHi);
              writeUint32BE(moovBytes, pos + 4, nextLo);
            }
          }
        }
      } else if (
        b.type === "moov" ||
        b.type === "trak" ||
        b.type === "mdia" ||
        b.type === "minf" ||
        b.type === "stbl"
      ) {
        walk(b.start + b.headerSize, b.end, depth + 1);
      }
    }
  };

  walk(0, moovBytes.length, 0);
}

function makeFreeBox(size: number): Uint8Array {
  const free = new Uint8Array(size);
  writeUint32BE(free, 0, size);
  free[4] = 0x66; // f
  free[5] = 0x72; // r
  free[6] = 0x65; // e
  free[7] = 0x65; // e
  return free;
}

function scrubFragmentedInPlace(bytes: Uint8Array, zeroTimestamps: boolean): Uint8Array {
  const out = new Uint8Array(bytes);

  const scrubRange = (start: number, end: number, depth: number) => {
    if (depth > 6) return;
    const boxes = parseTopLevelBoxes(out, start, end);
    for (const b of boxes) {
      if (b.type === "udta" || b.type === "meta" || b.type === "uuid") {
        if (b.size >= 8 && b.size <= 0xffffffff) {
          out.set(makeFreeBox(b.size), b.start);
        }
      } else if (b.type === "free" || b.type === "skip") {
        if (b.size > b.headerSize) {
          out.fill(0, b.start + b.headerSize, b.end);
        }
      } else if (zeroTimestamps && (b.type === "mvhd" || b.type === "tkhd" || b.type === "mdhd")) {
        zeroTimestampsInBox(out.subarray(b.start, b.end), b.headerSize);
      } else if (b.type === "moov" || b.type === "trak" || b.type === "mdia") {
        scrubRange(b.start + b.headerSize, b.end, depth + 1);
      }
    }
  };

  scrubRange(0, out.length, 0);
  return out;
}

export function stripMp4Lossless(bytes: Uint8Array, zeroTimestamps = true): Uint8Array {
  const topBoxes = parseTopLevelBoxes(bytes, 0, bytes.length);
  if (topBoxes.length === 0) return bytes;

  // Check for fragmented MP4 (moof/mvex/sidx) -> use safe in-place zero-filled `free` scrubbing
  const isFragmented =
    topBoxes.some((b) => b.type === "moof" || b.type === "sidx") ||
    containsBoxType(bytes, 0, bytes.length, "mvex");

  if (isFragmented) {
    return scrubFragmentedInPlace(bytes, zeroTimestamps);
  }

  // Standard MP4/MOV: remove metadata atoms & adjust stco/co64 offsets accurately
  const mdatIndex = topBoxes.findIndex((b) => b.type === "mdat");
  const mdatOriginalStart = mdatIndex >= 0 ? topBoxes[mdatIndex].start : -1;

  const rebuiltTop: Array<{ type: string; data: Uint8Array; originalStart: number }> = [];

  for (const box of topBoxes) {
    if (box.type === "udta" || box.type === "meta" || box.type === "uuid") {
      continue;
    }
    if (box.type === "free" || box.type === "skip") {
      // Drop free padding boxes completely (removes any hidden bytes stored inside free atoms)
      continue;
    }
    if (box.type === "moov") {
      const cleanMoov = rebuildContainerBox(bytes, box, zeroTimestamps, 0);
      rebuiltTop.push({ type: "moov", data: cleanMoov, originalStart: box.start });
    } else {
      rebuiltTop.push({
        type: box.type,
        data: new Uint8Array(bytes.subarray(box.start, box.end)),
        originalStart: box.start,
      });
    }
  }

  // Calculate exact shift of `mdat` start position
  if (mdatOriginalStart >= 0) {
    let newOffset = 0;
    let newMdatStart = -1;
    for (const item of rebuiltTop) {
      if (item.type === "mdat" && newMdatStart === -1) {
        newMdatStart = newOffset;
        break;
      }
      newOffset += item.data.length;
    }

    if (newMdatStart >= 0) {
      const delta = newMdatStart - mdatOriginalStart;
      if (delta !== 0) {
        for (const item of rebuiltTop) {
          if (item.type === "moov") {
            patchChunkOffsetsInMoov(item.data, delta);
          }
        }
      }
    }
  }

  return concatUint8Arrays(rebuiltTop.map((r) => r.data));
}

// =============================================================================
// SUBTLE PIXEL NORMALIZATION (±1 LSB organic dither, preserves alpha)
// =============================================================================

function applySubtlePixelNormalization(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  try {
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    const totalPixels = width * height;
    // Generate compact random entropy chunk and stride smoothly across pixels
    const entropy = new Uint8Array(4096);
    crypto.getRandomValues(entropy);

    for (let p = 0; p < totalPixels; p++) {
      const e = entropy[p & 4095];
      // Adjust ~25% of pixels by ±1 in one RGB channel (imperceptible visually, breaks exact pixel hashes)
      if ((e & 3) !== 0) continue;
      const idx = p * 4;
      if (data[idx + 3] === 0) continue; // Keep fully transparent pixels untouched
      const channel = (e >> 2) % 3;
      const delta = (e & 16) ? 1 : -1;
      const val = data[idx + channel] + delta;
      data[idx + channel] = val < 0 ? 1 : val > 255 ? 254 : val;
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Ignore if canvas is tainted or memory constrained
  }
}

export function generateCleanFilename(
  originalName: string,
  targetExt: string,
  neutralFilename: boolean,
  mediaKind: MediaKind
): string {
  const cleanExt = targetExt.replace(/^\./, "").toLowerCase();
  if (neutralFilename) {
    const arr = new Uint16Array(1);
    crypto.getRandomValues(arr);
    const rand = String((arr[0] % 9000) + 1000);
    const prefix = mediaKind === "video" ? "VID" : "IMG";
    return `${prefix}_${rand}.${cleanExt}`;
  }
  const dotIdx = originalName.lastIndexOf(".");
  const base = (dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName)
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 48);
  return `${base || "media"}_clean.${cleanExt}`;
}

// =============================================================================
// HIGH-LEVEL IMAGE CLEANER
// =============================================================================

export async function cleanImageFile(
  file: File,
  options: ImageCleanOptions
): Promise<CleanResult> {
  const beforeReport = await inspectMediaMetadata(file, file.name);
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const notes: string[] = [];

  // Lossless binary strip when requested and format supports it
  if (
    options.mode === "lossless" &&
    options.outputFormat === "original" &&
    !options.subtlePixelNormalize &&
    (beforeReport.format === "JPEG" ||
      beforeReport.format === "PNG" ||
      beforeReport.format === "WebP")
  ) {
    let stripped: Uint8Array;
    let mime = file.type;
    let ext = "png";

    if (beforeReport.format === "JPEG") {
      stripped = stripJpegLossless(rawBytes, options.keepColorProfile);
      mime = "image/jpeg";
      ext = "jpg";
      notes.push("Stripped JPEG APP1–APP15 (EXIF, XMP, IPTC, C2PA/JUMBF), COM comments, and trailing bytes losslessly.");
    } else if (beforeReport.format === "PNG") {
      stripped = stripPngLossless(rawBytes, options.keepColorProfile);
      mime = "image/png";
      ext = "png";
      notes.push("Removed all PNG ancillary chunks (tEXt, iTXt, zTXt, eXIf, tIME, caBX C2PA) while keeping bit-exact IDAT pixels.");
    } else {
      stripped = stripWebpLossless(rawBytes, options.keepColorProfile);
      mime = "image/webp";
      ext = "webp";
      notes.push("Stripped EXIF and XMP RIFF chunks and updated VP8X flags losslessly.");
    }

    const outCopy = new Uint8Array(stripped.byteLength);
    outCopy.set(stripped);
    const blob = new Blob([outCopy], { type: mime });
    const outName = generateCleanFilename(file.name, ext, options.neutralFilename, "image");
    const afterReport = await inspectMediaMetadata(blob, outName);

    return {
      blob,
      fileName: outName,
      mimeType: mime,
      methodUsed: "Lossless Binary Strip (Bit-Exact Pixels)",
      beforeReport,
      afterReport,
      notes,
    };
  }

  // Deep Clean Canvas Pixel Rebuild
  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image in browser."));
      el.src = imgUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable.");

    let targetMime = "image/png";
    let ext = "png";

    if (options.outputFormat === "jpeg" || (options.outputFormat === "original" && beforeReport.format === "JPEG")) {
      targetMime = "image/jpeg";
      ext = "jpg";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else if (options.outputFormat === "webp" || (options.outputFormat === "original" && beforeReport.format === "WebP")) {
      targetMime = "image/webp";
      ext = "webp";
    } else {
      targetMime = "image/png";
      ext = "png";
    }

    ctx.drawImage(img, 0, 0);

    if (options.subtlePixelNormalize) {
      applySubtlePixelNormalization(ctx, canvas.width, canvas.height);
      notes.push("Applied imperceptible ±1 LSB organic pixel normalization to break exact perceptual/file hashes.");
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Failed to encode cleaned image."))),
        targetMime,
        targetMime === "image/png" ? undefined : options.quality
      );
    });

    notes.push("Rebuilt image from fresh RGBA pixel buffer into a brand-new container with zero inherited metadata or C2PA manifests.");

    const outName = generateCleanFilename(file.name, ext, options.neutralFilename, "image");
    const afterReport = await inspectMediaMetadata(blob, outName);

    return {
      blob,
      fileName: outName,
      mimeType: targetMime,
      methodUsed: "Deep Clean Pixel Rebuild",
      beforeReport,
      afterReport,
      notes,
    };
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

// =============================================================================
// HIGH-LEVEL VIDEO CLEANER (Lossless MP4/MOV Strip + Full Local Re-encode)
// =============================================================================

function pickSupportedVideoMime(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder === "undefined") {
    return { mimeType: "video/webm", ext: "webm" };
  }
  const candidates = [
    { mimeType: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", ext: "mp4" },
    { mimeType: "video/mp4", ext: "mp4" },
    { mimeType: "video/webm;codecs=vp9,opus", ext: "webm" },
    { mimeType: "video/webm;codecs=vp8,opus", ext: "webm" },
    { mimeType: "video/webm", ext: "webm" },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return { mimeType: "", ext: "webm" };
}

export async function cleanVideoFile(
  file: File,
  options: VideoCleanOptions,
  onProgress?: (percent: number, stage: string) => void,
  signal?: AbortSignal
): Promise<CleanResult> {
  const beforeReport = await inspectMediaMetadata(file, file.name);
  const notes: string[] = [];

  // Mode 1: Fast Lossless Container Strip (MP4 / MOV / M4V)
  if (options.mode === "lossless" && beforeReport.format === "MP4/MOV") {
    onProgress?.(20, "Parsing ISOBMFF container atoms…");
    const rawBytes = new Uint8Array(await file.arrayBuffer());

    onProgress?.(65, "Stripping metadata atoms & patching chunk offsets…");
    const stripped = stripMp4Lossless(rawBytes, options.zeroTimestamps);
    const outCopy = new Uint8Array(stripped.byteLength);
    outCopy.set(stripped);

    const ext = file.name.toLowerCase().endsWith(".mov") ? "mov" : "mp4";
    const mime = ext === "mov" ? "video/quicktime" : "video/mp4";
    const blob = new Blob([outCopy], { type: mime });
    const outName = generateCleanFilename(file.name, ext, options.neutralFilename, "video");

    notes.push("Stripped udta, meta, QuickTime/iTunes tags, XMP/C2PA uuid boxes, and non-essential free padding without re-encoding video frames.");
    if (options.zeroTimestamps) {
      notes.push("Zeroed creation & modification timestamps in mvhd/tkhd/mdhd headers.");
    }

    onProgress?.(95, "Verifying cleaned video container…");
    const afterReport = await inspectMediaMetadata(blob, outName);
    onProgress?.(100, "Complete");

    return {
      blob,
      fileName: outName,
      mimeType: mime,
      methodUsed: "Lossless Container Strip (Zero Quality Loss)",
      beforeReport,
      afterReport,
      notes,
    };
  }

  // Mode 2: Full Local Re-encode (works for MP4, MOV, WebM, MKV)
  if (typeof MediaRecorder === "undefined") {
    throw new Error("Your browser does not support local MediaRecorder video re-encoding.");
  }

  onProgress?.(5, "Loading video decoder locally…");
  const videoUrl = URL.createObjectURL(file);

  try {
    const video = document.createElement("video");
    video.src = videoUrl;
    video.playsInline = true;
    video.preload = "auto";
    video.muted = !options.preserveAudio;
    video.crossOrigin = "anonymous";

    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onErr = () => {
        cleanup();
        reject(new Error("This video codec cannot be decoded in your browser. Try Lossless Strip for MP4/MOV."));
      };
      const cleanup = () => {
        video.removeEventListener("loadedmetadata", onLoaded);
        video.removeEventListener("error", onErr);
      };
      video.addEventListener("loadedmetadata", onLoaded);
      video.addEventListener("error", onErr);
    });

    if (!video.videoWidth || !video.videoHeight || !Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error("Video has invalid dimensions or duration.");
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable.");

    const canvasStream = canvas.captureStream(30);
    const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    let audioCtx: AudioContext | null = null;
    if (options.preserveAudio) {
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioCtx = new AudioCtx();
        const source = audioCtx.createMediaElementSource(video);
        const dest = audioCtx.createMediaStreamDestination();
        source.connect(dest);
        // Keep silent on user speakers while capturing clean audio stream
        const audioTracks = dest.stream.getAudioTracks();
        if (audioTracks.length > 0) {
          combinedTracks.push(...audioTracks);
        }
      } catch {
        notes.push("Audio track could not be captured; video was rebuilt without audio.");
      }
    }

    const combinedStream = new MediaStream(combinedTracks);
    const { mimeType, ext } = pickSupportedVideoMime();

    const recorderOptions: MediaRecorderOptions = {
      videoBitsPerSecond: Math.round(options.bitrateMbps * 1_000_000),
    };
    if (mimeType) recorderOptions.mimeType = mimeType;

    const recorder = new MediaRecorder(combinedStream, recorderOptions);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const recordedPromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || "video/webm" }));
      };
      recorder.onerror = () => reject(new Error("Local video recording failed."));
    });

    let rafId = 0;
    let stopped = false;

    const stopAll = () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(rafId);
      video.pause();
      if (recorder.state !== "inactive") recorder.stop();
      combinedTracks.forEach((t) => t.stop());
      if (audioCtx && audioCtx.state !== "closed") {
        audioCtx.close().catch(() => {});
      }
    };

    if (signal) {
      signal.addEventListener("abort", () => {
        stopAll();
      });
    }

    const drawFrame = () => {
      if (stopped) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      if (options.subtlePixelNormalize) {
        applySubtlePixelNormalization(ctx, canvas.width, canvas.height);
      }
      const pct = Math.min(92, Math.max(8, Math.round((video.currentTime / video.duration) * 84) + 8));
      onProgress?.(pct, `Re-encoding frames locally (${video.currentTime.toFixed(1)}s / ${video.duration.toFixed(1)}s)…`);
      if (!video.paused && !video.ended) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    video.onended = () => {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      stopAll();
    };

    recorder.start(250);
    if (audioCtx && audioCtx.state === "suspended") {
      await audioCtx.resume();
    }
    await video.play();
    rafId = requestAnimationFrame(drawFrame);

    let finalBlob = await recordedPromise;
    if (signal?.aborted) {
      throw new Error("Video cleaning was cancelled.");
    }

    // If browser recorded an MP4, also run lossless header scrub to clear encoder/timestamp atoms
    if (ext === "mp4") {
      onProgress?.(94, "Scrubbing output container headers…");
      const outBytes = new Uint8Array(await finalBlob.arrayBuffer());
      const scrubbed = stripMp4Lossless(outBytes, options.zeroTimestamps);
      const copy = new Uint8Array(scrubbed.byteLength);
      copy.set(scrubbed);
      finalBlob = new Blob([copy], { type: "video/mp4" });
    }

    notes.push("Decoded and re-encoded every frame locally into a fresh container, removing all original container atoms, C2PA boxes, and encoder metadata.");
    if (options.subtlePixelNormalize) {
      notes.push("Applied subtle per-frame ±1 LSB pixel normalization.");
    }

    const outName = generateCleanFilename(file.name, ext, options.neutralFilename, "video");
    onProgress?.(97, "Running post-clean verification audit…");
    const afterReport = await inspectMediaMetadata(finalBlob, outName);
    onProgress?.(100, "Complete");

    return {
      blob: finalBlob,
      fileName: outName,
      mimeType: finalBlob.type || mimeType || "video/webm",
      methodUsed: `Full Local Re-encode (${ext.toUpperCase()})`,
      beforeReport,
      afterReport,
      notes,
    };
  } finally {
    URL.revokeObjectURL(videoUrl);
  }
}
