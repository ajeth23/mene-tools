// Dedicated Web Worker for 100% local Whisper transcription via @huggingface/transformers
import { pipeline, env, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";

// Always fetch models & ONNX WASM runtime from CDN and cache in browser Cache API
env.allowLocalModels = false;
env.useBrowserCache = true;
if (env.backends?.onnx?.wasm) {
  env.backends.onnx.wasm.wasmPaths =
    "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/";
}

let activeModelId = "";
let activeDevice: "webgpu" | "wasm" = "wasm";
let transcriberPromise: Promise<AutomaticSpeechRecognitionPipeline> | null = null;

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
  onProgress: (info: { status?: string; file?: string; progress?: number }) => void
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
      dtype: device === "webgpu" ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8",
      progress_callback: (data: { status?: string; file?: string; progress?: number }) => {
        onProgress(data);
      },
    })) as AutomaticSpeechRecognitionPipeline;
    return pipe;
  };

  transcriberPromise = loadWithDevice(activeDevice).catch(async (err) => {
    if (activeDevice === "webgpu") {
      // Fall back cleanly to WASM CPU if WebGPU fails on this device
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

  try {
    self.postMessage({ type: "status", stage: "Loading Whisper model…", progress: 5 });

    const { pipe, device } = await getTranscriber(modelId, (info) => {
      if (info.status === "progress" && typeof info.progress === "number") {
        self.postMessage({
          type: "download",
          file: info.file || "model",
          progress: Math.round(info.progress),
        });
      }
    });

    self.postMessage({
      type: "status",
      stage: `Transcribing locally (${device.toUpperCase()})…`,
      progress: 15,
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
