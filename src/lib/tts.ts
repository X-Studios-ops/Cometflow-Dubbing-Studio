import type { KokoroTTS } from "kokoro-js";
import {
  applyPitch,
  concatWithSilence,
  hasAudibleSpeech,
  peakAmplitude,
  sanitizeSamples,
  speedForPitch,
} from "./audio";
import { clamp } from "./format";
import { MAX_SPEED, MIN_SPEED, splitScript } from "./script";

export type EngineId = "lite" | "fast";
export type KokoroVoiceId = NonNullable<NonNullable<Parameters<KokoroTTS["generate"]>[1]>["voice"]>;

export interface EngineInfo {
  id: EngineId;
  name: string;
  device: "wasm" | "webgpu";
  dtype: "q8" | "fp32";
  /** Estimated download for the model weights, voice file and tokenizer. */
  modelBytes: number;
  /** Uncompressed ONNX runtime fetched once from jsDelivr. */
  runtimeBytes: number;
  summary: string;
  detail: string;
}

const MB = 1_000_000;

export const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";
export const MODEL_REVISION = "main";
export const SAMPLE_RATE = 24_000;

export const ENGINES: Record<EngineId, EngineInfo> = {
  lite: {
    id: "lite",
    name: "Lite",
    device: "wasm",
    dtype: "q8",
    modelBytes: 93 * MB,
    runtimeBytes: 22 * MB,
    summary: "Works on most devices",
    detail: "About 92 MB model + 22 MB speech runtime, first time. Slower: plan for 2–4× the speech length.",
  },
  fast: {
    id: "fast",
    name: "Fast",
    device: "webgpu",
    dtype: "fp32",
    modelBytes: 326 * MB,
    runtimeBytes: 22 * MB,
    summary: "Experimental. Needs WebGPU.",
    detail:
      "About 326 MB model + 22 MB speech runtime, first time. Faster when it works, but some graphics drivers fail. If it fails, Cometflow switches to Lite in this session.",
  },
};

export interface DownloadProgress {
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  fileLabel: string;
  /** True when the engine was already in memory or came from the browser cache. */
  cached: boolean;
}

export interface DownloadEvent {
  status?: string;
  file?: string;
  name?: string;
  progress?: number;
  loaded?: number;
  total?: number;
}

/**
 * Collects Transformers.js progress events and turns them into one smooth
 * progress figure. The model file dominates the download, so its events carry
 * almost all of the movement.
 */
export class DownloadTracker {
  private readonly files = new Map<string, { loaded: number; total: number }>();

  constructor(
    private readonly expectedBytes: number,
    private readonly onUpdate: (progress: DownloadProgress) => void,
  ) {}

  handle(event: DownloadEvent): void {
    if (!event || typeof event !== "object") return;
    const file = event.file ?? event.name;
    if (!file) return;
    const status = event.status ?? "";
    if (status === "initiate" || status === "download" || status === "ready") return;

    const knownTotal = typeof event.total === "number" && event.total > 0 ? event.total : 0;
    const previous = this.files.get(file) ?? { loaded: 0, total: knownTotal };
    let loaded = previous.loaded;
    let total = knownTotal || previous.total;

    if (status === "done") {
      if (total > 0) loaded = total;
      else loaded = Math.max(previous.loaded, typeof event.loaded === "number" ? event.loaded : previous.loaded);
      this.files.set(file, { loaded, total });
    } else {
      if (typeof event.loaded === "number" && Number.isFinite(event.loaded)) {
        loaded = event.loaded;
      } else if (typeof event.progress === "number" && total > 0) {
        loaded = (event.progress / 100) * total;
      } else {
        return;
      }
      if (total > 0) loaded = Math.min(loaded, total);
      this.files.set(file, { loaded: Math.max(loaded, previous.loaded), total });
    }

    let loadedSum = 0;
    for (const entry of this.files.values()) loadedSum += entry.loaded;
    const percent = clamp(loadedSum / this.expectedBytes, 0, 0.985);
    const label = file.toLowerCase().includes(".onnx")
      ? "Voice model"
      : file.toLowerCase().includes("tokenizer")
        ? "Voice data"
        : "Voice files";
    this.onUpdate({
      loadedBytes: Math.min(loadedSum, this.expectedBytes),
      totalBytes: this.expectedBytes,
      percent,
      fileLabel: label,
      cached: false,
    });
  }
}

/** A speech engine the rest of the app can call without knowing where it runs. */
export interface SpeechSynth {
  synthesize(
    text: string,
    voiceId: string,
    speed: number,
  ): Promise<{ audio: Float32Array; samplingRate: number }>;
  /** Free the model and any worker. Safe to call more than once. */
  dispose?(): void;
}

export interface LoadTtsOptions {
  /** Fall back to Lite when Fast cannot start. Defaults to true. */
  allowFallback?: boolean;
  onDownload?: (progress: DownloadProgress) => void;
  onStatus?: (status: string) => void;
  onFallback?: (reason: string) => void;
}

export interface LoadedEngine {
  synth: SpeechSynth;
  engine: EngineId;
  usedFallback: boolean;
}

type FastWorkerResponse =
  | { type: "progress"; event: DownloadEvent }
  | { type: "loaded"; id: number }
  | { type: "result"; id: number; samples: Float32Array; samplingRate: number }
  | { type: "error"; id: number; stage: "load" | "generate"; message: string };

interface PendingWorkerRequest {
  resolve: (value: FastWorkerResponse) => void;
  reject: (error: Error) => void;
  onProgress?: (event: DownloadEvent) => void;
}

/**
 * Main-thread handle for the Fast engine worker. The worker is terminated on
 * failure (or cancel), so the main thread's WASM runtime stays healthy for
 * the Lite fallback.
 */
class FastWorkerSynth implements SpeechSynth {
  private readonly worker: Worker;
  private nextId = 1;
  private readonly pending = new Map<number, PendingWorkerRequest>();
  private stopped = false;

  constructor() {
    if (typeof Worker === "undefined") {
      throw new Error("Web Workers are not available in this browser.");
    }
    this.worker = new Worker(new URL("../workers/fastTts.worker.ts", import.meta.url), {
      type: "module",
      name: "cometflow-fast-tts",
    });
    this.worker.onmessage = (event: MessageEvent<FastWorkerResponse>) => {
      const data = event.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "progress") {
        for (const request of this.pending.values()) request.onProgress?.(data.event);
        return;
      }
      const request = this.pending.get(data.id);
      if (!request) return;
      this.pending.delete(data.id);
      if (data.type === "error") {
        request.reject(new Error(data.message || "The Fast engine stopped unexpectedly."));
        return;
      }
      if (data.type === "result") {
        const samples = data.samples instanceof Float32Array ? data.samples : new Float32Array(0);
        request.resolve({ ...data, samples });
        return;
      }
      request.resolve(data);
    };
    this.worker.onerror = (event) => {
      this.failAll(new Error(event.message || "The Fast engine worker stopped unexpectedly."));
    };
    this.worker.onmessageerror = () => {
      this.failAll(new Error("The Fast engine worker sent an unreadable message."));
    };
  }

  private failAll(error: Error): void {
    for (const request of this.pending.values()) request.reject(error);
    this.pending.clear();
  }

  private request(
    message: { type: "load"; modelId: string; dtype: "fp32"; device: "webgpu" } | { type: "generate"; text: string; voiceId: string; speed: number },
    onProgress?: (event: DownloadEvent) => void,
  ): Promise<FastWorkerResponse> {
    if (this.stopped) return Promise.reject(new Error("The Fast engine was stopped."));
    const id = this.nextId;
    this.nextId += 1;
    return new Promise<FastWorkerResponse>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onProgress });
      this.worker.postMessage({ ...message, id });
    });
  }

  async load(modelId: string, onProgress: (event: DownloadEvent) => void): Promise<void> {
    await this.request({ type: "load", modelId, dtype: "fp32", device: "webgpu" }, onProgress);
  }

  async synthesize(text: string, voiceId: string, speed: number) {
    const response = await this.request({ type: "generate", text, voiceId, speed });
    if (response.type !== "result") throw new Error("The Fast engine returned an unexpected reply.");
    return { audio: response.samples, samplingRate: response.samplingRate };
  }

  dispose(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.failAll(createAbortError("The Fast engine was stopped."));
    this.worker.terminate();
  }
}

function wrapLiteKokoro(tts: KokoroTTS): SpeechSynth {
  return {
    async synthesize(text, voiceId, speed) {
      const raw = await tts.generate(text, { voice: voiceId as KokoroVoiceId, speed });
      const audio = raw?.audio;
      return {
        audio: audio instanceof Float32Array ? audio : new Float32Array(0),
        samplingRate:
          typeof raw?.sampling_rate === "number" && raw.sampling_rate > 0 ? raw.sampling_rate : SAMPLE_RATE,
      };
    },
    dispose() {
      try {
        void tts.model.dispose();
      } catch {
        // The session may already be gone after a failed inference.
      }
    },
  };
}

const loadedEngines = new Map<EngineId, SpeechSynth>();
const loadingEngines = new Map<EngineId, Promise<SpeechSynth>>();

function completeProgress(info: EngineInfo, cached: boolean): DownloadProgress {
  return {
    loadedBytes: info.modelBytes,
    totalBytes: info.modelBytes,
    percent: 1,
    fileLabel: cached ? "Voice engine ready (from cache)" : "Voice engine ready",
    cached,
  };
}

async function loadFresh(info: EngineInfo, options: LoadTtsOptions): Promise<SpeechSynth> {
  const tracker = new DownloadTracker(info.modelBytes, (progress) => options.onDownload?.(progress));
  options.onDownload?.({
    loadedBytes: 0,
    totalBytes: info.modelBytes,
    percent: 0,
    fileLabel: "Preparing the voice engine",
    cached: false,
  });
  options.onStatus?.(info.id === "fast" ? "Starting the Fast engine (WebGPU)" : "Starting the Lite engine");

  if (info.id === "fast") {
    const synth = new FastWorkerSynth();
    try {
      await synth.load(MODEL_ID, (event) => tracker.handle(event));
    } catch (error) {
      synth.dispose();
      throw error;
    }
    options.onDownload?.(completeProgress(info, false));
    return synth;
  }

  // Loaded on demand so the landing page and studio shell stay small.
  const { KokoroTTS } = await import("kokoro-js");
  const tts = await KokoroTTS.from_pretrained(MODEL_ID, {
    dtype: info.dtype,
    device: info.device,
    progress_callback: (event) => tracker.handle(event as DownloadEvent),
  });
  options.onDownload?.(completeProgress(info, false));
  return wrapLiteKokoro(tts);
}

async function loadOne(info: EngineInfo, options: LoadTtsOptions): Promise<SpeechSynth> {
  const existing = loadedEngines.get(info.id);
  if (existing) {
    options.onDownload?.(completeProgress(info, true));
    return existing;
  }
  const inFlight = loadingEngines.get(info.id);
  if (inFlight) {
    const synth = await inFlight;
    options.onDownload?.(completeProgress(info, true));
    return synth;
  }

  const promise = loadFresh(info, options);
  loadingEngines.set(info.id, promise);
  try {
    const synth = await promise;
    loadedEngines.set(info.id, synth);
    return synth;
  } finally {
    loadingEngines.delete(info.id);
  }
}

function cleanErrorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/\s+/g, " ").trim().slice(0, 180);
}

export function friendlyLoadError(error: unknown, engine: EngineId): string {
  const message = cleanErrorMessage(error);
  if (/fetch|network|load failed|offline|dynamically imported module|importing/i.test(message)) {
    return "The voice model could not be downloaded. Check your internet connection and try again. The first run needs about 92 MB for Lite or 326 MB for Fast.";
  }
  if (/webgpu|gpu|adapter|shader|device lost|web worker|worker/i.test(message)) {
    return "The Fast engine needs WebGPU and Web Workers, and they could not start on this device. Switch the voice engine to Lite and try again.";
  }
  return `The ${ENGINES[engine].name} voice engine could not start. ${message || "No error details were provided."}`;
}

/**
 * Load the chosen engine. Fast runs in its own worker; if that worker cannot
 * start, it is stopped and Lite loads instead, reported through `onFallback`.
 */
export async function loadTts(engine: EngineId, options: LoadTtsOptions = {}): Promise<LoadedEngine> {
  const info = ENGINES[engine];
  try {
    const synth = await loadOne(info, options);
    return { synth, engine, usedFallback: false };
  } catch (error) {
    if (engine === "fast" && options.allowFallback !== false) {
      options.onFallback?.(friendlyLoadError(error, "fast"));
      try {
        const synth = await loadOne(ENGINES.lite, options);
        return { synth, engine: "lite", usedFallback: true };
      } catch (fallbackError) {
        throw new Error(friendlyLoadError(fallbackError, "lite"));
      }
    }
    throw new Error(friendlyLoadError(error, engine));
  }
}

export function isEngineLoaded(engine: EngineId): boolean {
  return loadedEngines.has(engine);
}

/** Stop any loaded engines and free their memory. Used when leaving the studio. */
export function releaseEngines(): void {
  for (const synth of loadedEngines.values()) {
    try {
      synth.dispose?.();
    } catch {
      // Nothing left to free.
    }
  }
  loadedEngines.clear();
}

export interface SpeechProgress {
  chunkIndex: number;
  chunkCount: number;
  percent: number;
  text: string;
}

export interface SpeechOptions {
  text: string;
  voiceId: string;
  speed: number;
  pitch: number;
  signal?: AbortSignal;
  onProgress?: (progress: SpeechProgress) => void;
}

export interface SpeechResult {
  samples: Float32Array;
  sampleRate: number;
  duration: number;
  chunkCount: number;
}

export function createAbortError(message = "Cancelled."): Error {
  const error = new Error(message);
  error.name = "AbortError";
  return error;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

/** The model loaded, but the engine threw while turning text into audio. */
export class SpeechEngineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SpeechEngineError";
  }
}

export function isSpeechEngineError(error: unknown): boolean {
  return error instanceof Error && error.name === "SpeechEngineError";
}

function describeEngineFailure(error: unknown): string {
  const message = cleanErrorMessage(error);
  if (/^\d+$/.test(message)) return `The speech engine stopped with error ${message}.`;
  return message || "The speech engine stopped unexpectedly.";
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw createAbortError("Generation cancelled.");
}

/**
 * Generate speech for a whole script. Long scripts are split into sentences,
 * synthesized one chunk at a time and joined with a short pause.
 */
export async function generateSpeech(synth: SpeechSynth, options: SpeechOptions): Promise<SpeechResult> {
  const chunks = splitScript(options.text);
  if (chunks.length === 0) throw new Error("The script has no speakable words.");

  const speed = clamp(options.speed, MIN_SPEED, MAX_SPEED);
  const pitch = clamp(options.pitch, -3, 3);
  const modelSpeed = speedForPitch(speed, pitch);
  const pieces: Float32Array[] = [];
  let sampleRate = SAMPLE_RATE;

  for (let index = 0; index < chunks.length; index += 1) {
    throwIfAborted(options.signal);
    const chunk = chunks[index];
    let raw: { audio: Float32Array; samplingRate: number };
    try {
      raw = await synth.synthesize(chunk, options.voiceId, modelSpeed);
    } catch (error) {
      throw new SpeechEngineError(
        `Speech generation failed on part ${index + 1} of ${chunks.length}. ${describeEngineFailure(error)}`,
      );
    }
    const audio = raw?.audio;
    if (!(audio instanceof Float32Array) || audio.length === 0) {
      throw new Error(`Part ${index + 1} of the script produced no audio. Try a different voice or shorter lines.`);
    }
    if (!Number.isFinite(peakAmplitude(audio)) || peakAmplitude(audio) < 0.0005) {
      throw new Error(
        `Part ${index + 1} of the script produced no sound. Try a different voice, or remove unusual symbols from that line.`,
      );
    }
    if (typeof raw.samplingRate === "number" && raw.samplingRate > 0) sampleRate = raw.samplingRate;
    pieces.push(applyPitch(audio, pitch));
    options.onProgress?.({
      chunkIndex: index + 1,
      chunkCount: chunks.length,
      percent: Math.round(((index + 1) / chunks.length) * 100),
      text: chunk,
    });
  }

  throwIfAborted(options.signal);
  const joined = concatWithSilence(pieces, sampleRate);
  const samples = sanitizeSamples(joined);
  if (!hasAudibleSpeech(samples)) {
    throw new Error("The voice returned silence. Try another voice, or shorten the script.");
  }

  return {
    samples,
    sampleRate,
    duration: samples.length / sampleRate,
    chunkCount: chunks.length,
  };
}

export interface SpeechFallbackHelpers {
  /** Called when Fast loaded but could not produce speech. */
  onFallback?: (reason: string) => void;
  /** Progress while the Lite engine is loaded for the fallback attempt. */
  onDownload?: (progress: DownloadProgress) => void;
  onStatus?: (status: string) => void;
}

export interface SpeechWithEngine {
  speech: SpeechResult;
  engine: EngineId;
  usedFallback: boolean;
}

/** Injectable pieces so the fallback logic can be unit tested without a browser. */
export interface SpeechFallbackRuntime {
  loadLite: (helpers: SpeechFallbackHelpers) => Promise<LoadedEngine>;
  generate: (synth: SpeechSynth, options: SpeechOptions) => Promise<SpeechResult>;
  dispose: (synth: SpeechSynth) => void;
}

const DEFAULT_FALLBACK_RUNTIME: SpeechFallbackRuntime = {
  loadLite: (helpers) =>
    loadTts("lite", {
      allowFallback: false,
      onDownload: helpers.onDownload,
      onStatus: helpers.onStatus,
    }),
  generate: (synth, options) => generateSpeech(synth, options),
  dispose: (synth) => {
    try {
      synth.dispose?.();
    } catch {
      // The engine may already be stopped.
    }
  },
};

/**
 * Generate speech, and if the experimental Fast engine loaded but failed to
 * speak, stop its worker and retry the same script on the Lite engine in the
 * same session. Cancellation and silence errors are not retried.
 */
export async function generateSpeechWithFallback(
  loaded: LoadedEngine,
  options: SpeechOptions,
  helpers: SpeechFallbackHelpers = {},
  runtime: SpeechFallbackRuntime = DEFAULT_FALLBACK_RUNTIME,
): Promise<SpeechWithEngine> {
  try {
    const speech = await runtime.generate(loaded.synth, options);
    return { speech, engine: loaded.engine, usedFallback: false };
  } catch (error) {
    if (loaded.engine !== "fast" || !isSpeechEngineError(error)) throw error;
    if (options.signal?.aborted) throw createAbortError("Generation cancelled.");

    helpers.onFallback?.(error instanceof Error ? error.message : "The Fast engine could not generate speech.");
    runtime.dispose(loaded.synth);
    loadedEngines.delete(loaded.engine);

    let lite: LoadedEngine;
    try {
      lite = await runtime.loadLite(helpers);
    } catch (fallbackError) {
      throw new Error(
        `The Fast engine could not generate speech, and the Lite engine could not start either. ${friendlyLoadError(fallbackError, "lite")}`,
      );
    }

    try {
      const speech = await runtime.generate(lite.synth, options);
      return { speech, engine: "lite", usedFallback: true };
    } catch (fallbackError) {
      if (isAbortError(fallbackError)) throw fallbackError;
      const detail = cleanErrorMessage(fallbackError) || "The Lite engine stopped unexpectedly.";
      throw new Error(`The Fast engine could not generate speech, and the Lite engine also failed. ${detail}`);
    }
  }
}
