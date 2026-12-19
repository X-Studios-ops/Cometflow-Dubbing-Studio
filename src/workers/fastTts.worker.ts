/// <reference lib="webworker" />
/**
 * Runs the experimental WebGPU (Fast) engine in its own worker.
 *
 * A failed WebGPU inference can break the ONNX/WASM runtime for the rest of
 * the tab. Keeping Fast in a separate worker lets Cometflow terminate that
 * worker and retry the same job on the main-thread Lite engine, without a
 * page reload.
 */
import type { KokoroTTS } from "kokoro-js";

type Incoming =
  | { type: "load"; id: number; modelId: string; dtype: "fp32"; device: "webgpu" }
  | { type: "generate"; id: number; text: string; voiceId: string; speed: number };

interface WorkerScope {
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
  onmessage: ((event: MessageEvent<Incoming>) => void) | null;
}

const scope = self as unknown as WorkerScope;
let tts: KokoroTTS | null = null;

function errorText(error: unknown): string {
  if (typeof error === "number") return String(error);
  if (error instanceof Error) return error.message || error.name || "The Fast engine stopped.";
  const text = String(error ?? "");
  return text || "The Fast engine stopped.";
}

scope.onmessage = async (event) => {
  const message = event.data;
  if (!message || typeof message !== "object") return;

  if (message.type === "load") {
    try {
      const { KokoroTTS } = await import("kokoro-js");
      tts = await KokoroTTS.from_pretrained(message.modelId, {
        dtype: message.dtype,
        device: message.device,
        progress_callback: (progress) => scope.postMessage({ type: "progress", event: progress }),
      });
      scope.postMessage({ type: "loaded", id: message.id });
    } catch (error) {
      tts = null;
      scope.postMessage({ type: "error", id: message.id, stage: "load", message: errorText(error) });
    }
    return;
  }

  if (message.type === "generate") {
    if (!tts) {
      scope.postMessage({ type: "error", id: message.id, stage: "generate", message: "The Fast engine is not loaded." });
      return;
    }
    try {
      const raw = await tts.generate(message.text, {
        voice: message.voiceId as Parameters<KokoroTTS["generate"]>[1] extends infer T
          ? T extends { voice?: infer V }
            ? V
            : never
          : never,
        speed: message.speed,
      });
      const audio = raw?.audio;
      const samples = audio instanceof Float32Array ? audio : new Float32Array(0);
      const samplingRate = typeof raw?.sampling_rate === "number" && raw.sampling_rate > 0 ? raw.sampling_rate : 24_000;
      scope.postMessage({ type: "result", id: message.id, samples, samplingRate }, [samples.buffer]);
    } catch (error) {
      scope.postMessage({ type: "error", id: message.id, stage: "generate", message: errorText(error) });
    }
  }
};
