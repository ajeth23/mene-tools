// Dedicated Web Worker for 100% local Whisper transcription via @huggingface/transformers
import { pipeline, env, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";

// Always fetch models from Hugging Face CDN and cache in browser Cache API.
// Let @huggingface/transformers@4.4.0 manage its built-in onnxruntime-web@1.31.1 CDN wasmPaths & WASM cache automatically.
env.allowLocalModels = false;
env.useBrowserCache = true;
if (env.backends?.onnx?.wasm && !self.crossOriginIsolated) {
  env.backends.onnx.wasm.numThreads = 1;
}

let activeModelId = "";
let activeDevice: "webgpu" | "wasm" = "wasm";
let transcriberPromise: Promise<AutomaticSpeechRecognitionPipeline> | null = null;

interface ProgressPayload {
  status?: string;
  file?: string;
  loaded?: number;
  total?: number;
  progress?: number;
}

async function hasWebGpu(): Promise<boolean> {
  try {
    const nav = self.navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } };
    if (!nav?.gpu) return false;
    const adapter = await nav.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

async function getTranscriber(
  modelId: string,
  onProgress: (info: ProgressPayload) => void
): Promise<{ pipe: AutomaticSpeechRecognitionPipeline; device: "webgpu" | "wasm" }> {
  if (transcriberPromise && activeModelId === modelId) {
    const pipe = await transcriberPromise;
    return { pipe, device: activeDevice };
  }

  activeModelId = modelId;
  const preferGpu = await hasWebGpu();
  activeDevice = preferGpu ? "webgpu" : "wasm";

  const loadWithDevice = async (device: "webgpu" | "wasm") => {
    const pipe = (await (pipeline as any)("automatic-speech-recognition", modelId, {
      device,
      dtype: "q8",
      progress_callback: (data: ProgressPayload) => {
        onProgress(data);
      },
    })) as AutomaticSpeechRecognitionPipeline;
    return pipe;
  };

  transcriberPromise = loadWithDevice(activeDevice).catch(async (err) => {
    if (activeDevice === "webgpu") {
      activeDevice = "wasm";
      return loadWithDevice("wasm");
    }
    transcriberPromise = null;
    throw err;
  });

  const pipe = await transcriberPromise;
  return { pipe, device: activeDevice };
}

self.addEventListener("message", async (event: MessageEvent) => {
  const { type, audio, modelId, language, task } = event.data as {
    type: string;
    audio: Float32Array;
    modelId: string;
    language: string;
    task: "transcribe" | "translate";
  };

  if (type !== "transcribe") return;

  // Aggregate progress smoothly across ALL model files so percentage never jumps backwards
  const fileProgress = new Map<string, { loaded: number; total: number }>();
  let maxSentPercent = 0;

  try {
    self.postMessage({ type: "status", phase: "loading", stage: "Preparing model…", progress: 0 });

    const { pipe, device } = await getTranscriber(modelId, (info) => {
      const fileKey = info.file;
      if (!fileKey) return;

      if (info.status === "initiate") {
        if (!fileProgress.has(fileKey)) {
          fileProgress.set(fileKey, { loaded: 0, total: 0 });
        }
        return;
      }

      if (info.status === "progress") {
        const prev = fileProgress.get(fileKey) || { loaded: 0, total: 0 };
        const total =
          typeof info.total === "number" && info.total > 0 ? info.total : prev.total;
        const loaded =
          typeof info.loaded === "number" && info.loaded >= 0
            ? info.loaded
            : total > 0 && typeof info.progress === "number"
            ? Math.round((info.progress / 100) * total)
            : prev.loaded;

        fileProgress.set(fileKey, { loaded: Math.max(prev.loaded, loaded), total });
      } else if (info.status === "done") {
        const prev = fileProgress.get(fileKey);
        if (prev && prev.total > 0) {
          fileProgress.set(fileKey, { loaded: prev.total, total: prev.total });
        }
      } else {
        return;
      }

      // Compute combined bytes across all discovered weight files (only emit once real bytes exist)
      let totalLoaded = 0;
      let totalBytes = 0;
      for (const entry of fileProgress.values()) {
        if (entry.total > 0) {
          totalLoaded += Math.min(entry.loaded, entry.total);
          totalBytes += entry.total;
        }
      }

      if (totalBytes > 0) {
        // Reserve 100% for when pipeline init actually resolves
        const rawPct = Math.min(99, Math.round((totalLoaded / totalBytes) * 100));
        if (rawPct > maxSentPercent) {
          maxSentPercent = rawPct;
          self.postMessage({
            type: "download",
            progress: maxSentPercent,
            loadedMB: Number((totalLoaded / (1024 * 1024)).toFixed(1)),
            totalMB: Number((totalBytes / (1024 * 1024)).toFixed(1)),
          });
        }
      }
    });

    self.postMessage({
      type: "status",
      phase: "transcribing",
      stage: `Transcribing (${device === "webgpu" ? "GPU" : "CPU"})…`,
      progress: 100,
    });

    const options: Record<string, unknown> = {
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: true,
      task,
    };

    if (language && language !== "auto") {
      options.language = language;
    }

    const output = (await (pipe as any)(audio, options)) as {
      text: string;
      chunks?: Array<{ text: string; timestamp: [number, number | null] }>;
    };

    self.postMessage({
      type: "complete",
      device,
      text: (output.text || "").trim(),
      chunks: (output.chunks || []).map((c) => ({
        text: (c.text || "").trim(),
        timestamp: c.timestamp || [0, null],
      })),
    });
  } catch (err: unknown) {
    self.postMessage({
      type: "error",
      message: err instanceof Error ? err.message : "Local transcription failed.",
    });
  }
});
