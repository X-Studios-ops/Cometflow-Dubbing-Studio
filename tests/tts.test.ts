import { describe, expect, it, vi } from "vitest";
import {
  DownloadTracker,
  SpeechEngineError,
  createAbortError,
  generateSpeech,
  generateSpeechWithFallback,
  isAbortError,
  type DownloadProgress,
  type LoadedEngine,
  type SpeechFallbackHelpers,
  type SpeechFallbackRuntime,
  type SpeechOptions,
  type SpeechResult,
  type SpeechSynth,
} from "../src/lib/tts";

describe("DownloadTracker", () => {
  it("aggregates progress from several files into one percentage", () => {
    const updates: DownloadProgress[] = [];
    const tracker = new DownloadTracker(1000, (progress) => updates.push(progress));

    tracker.handle({ status: "progress", file: "onnx/model_quantized.onnx", loaded: 400, total: 800, progress: 50 });
    expect(updates.at(-1)?.percent).toBeCloseTo(0.4, 5);
    expect(updates.at(-1)?.loadedBytes).toBe(400);
    expect(updates.at(-1)?.fileLabel).toBe("Voice model");
    expect(updates.at(-1)?.cached).toBe(false);

    tracker.handle({ status: "progress", file: "tokenizer.json", loaded: 100, total: 200, progress: 50 });
    expect(updates.at(-1)?.percent).toBeCloseTo(0.5, 5);
    expect(updates.at(-1)?.fileLabel).toBe("Voice data");

    tracker.handle({ status: "done", file: "onnx/model_quantized.onnx", total: 800, loaded: 800 });
    expect(updates.at(-1)?.loadedBytes).toBe(900);
    expect(updates.at(-1)?.percent).toBeCloseTo(0.9, 5);
  });

  it("never moves backwards for the same file", () => {
    const updates: DownloadProgress[] = [];
    const tracker = new DownloadTracker(1000, (progress) => updates.push(progress));

    tracker.handle({ status: "progress", file: "onnx/model_quantized.onnx", loaded: 600, total: 800 });
    tracker.handle({ status: "progress", file: "onnx/model_quantized.onnx", loaded: 300, total: 800 });
    expect(updates.at(-1)?.loadedBytes).toBe(600);
  });

  it("caps the displayed value below 100% until loading really finishes", () => {
    const updates: DownloadProgress[] = [];
    const tracker = new DownloadTracker(1000, (progress) => updates.push(progress));

    tracker.handle({ status: "progress", file: "onnx/model_quantized.onnx", loaded: 1200, total: 1300 });
    expect(updates.at(-1)?.percent).toBe(0.985);
    expect(updates.at(-1)?.loadedBytes).toBe(1000);
  });

  it("ignores events without useful numbers or files", () => {
    const updates: DownloadProgress[] = [];
    const tracker = new DownloadTracker(1000, (progress) => updates.push(progress));

    tracker.handle({ status: "initiate", file: "onnx/model_quantized.onnx" });
    tracker.handle({ status: "progress", file: "onnx/model_quantized.onnx" });
    tracker.handle({ status: "progress", loaded: 10, total: 20 });
    tracker.handle({ status: "progress", file: "onnx/model_quantized.onnx", progress: 50, total: 400 });
    expect(updates).toHaveLength(1);
    expect(updates[0].loadedBytes).toBe(200);
    expect(updates[0].percent).toBeCloseTo(0.2, 5);
  });
});

const SPEECH_OPTIONS: SpeechOptions = { text: "Hello world.", voiceId: "af_heart", speed: 1, pitch: 0 };

function loaded(engine: "lite" | "fast", synth: SpeechSynth): LoadedEngine {
  return { synth, engine, usedFallback: false };
}

function speechResult(seconds = 1): SpeechResult {
  return {
    samples: new Float32Array(24_000 * seconds).fill(0.25),
    sampleRate: 24_000,
    duration: seconds,
    chunkCount: 1,
  };
}

function audibleSynth(samples = 12_000): SpeechSynth {
  return {
    synthesize: vi.fn(async () => ({ audio: new Float32Array(samples).fill(0.25), samplingRate: 24_000 })),
  };
}

describe("generateSpeech", () => {
  it("uses the SpeechSynth interface and returns joined audio", async () => {
    const synth = audibleSynth();
    const progress: number[] = [];
    const result = await generateSpeech(synth, { ...SPEECH_OPTIONS, onProgress: (p) => progress.push(p.chunkIndex) });
    expect(synth.synthesize).toHaveBeenCalledWith("Hello world.", "af_heart", 1);
    expect(result.sampleRate).toBe(24_000);
    expect(result.duration).toBeCloseTo(0.5, 2);
    expect(progress).toEqual([1]);
  });

  it("wraps a thrown engine error as SpeechEngineError", async () => {
    const synth: SpeechSynth = {
      synthesize: async () => {
        throw 438079896;
      },
    };
    await expect(generateSpeech(synth, SPEECH_OPTIONS)).rejects.toSatisfy(
      (error: unknown) => error instanceof SpeechEngineError && /438079896/.test(error.message),
    );
  });

  it("does not mark silence as an engine error", async () => {
    const silent: SpeechSynth = {
      synthesize: async () => ({ audio: new Float32Array(12_000), samplingRate: 24_000 }),
    };
    await expect(generateSpeech(silent, SPEECH_OPTIONS)).rejects.toThrow(/no sound/i);
  });
});

describe("generateSpeechWithFallback", () => {
  it("stops Fast and finishes on Lite in the same session after a real engine failure", async () => {
    const fast: SpeechSynth = {
      synthesize: vi.fn(async () => {
        throw 438079896;
      }),
      dispose: vi.fn(),
    };
    const lite = audibleSynth();
    const downloads: DownloadProgress[] = [];
    const statuses: string[] = [];
    const reasons: string[] = [];
    const loadLite = vi.fn(async (helpers: SpeechFallbackHelpers) => {
      helpers.onStatus?.("Starting the Lite engine");
      helpers.onDownload?.({ loadedBytes: 10, totalBytes: 20, percent: 0.5, fileLabel: "Voice model", cached: false });
      return loaded("lite", lite);
    });
    const runtime: SpeechFallbackRuntime = {
      loadLite,
      generate: (synth, options) => generateSpeech(synth, options),
      dispose: (synth) => synth.dispose?.(),
    };

    const outcome = await generateSpeechWithFallback(loaded("fast", fast), SPEECH_OPTIONS, {
      onFallback: (reason) => reasons.push(reason),
      onDownload: (progress) => downloads.push(progress),
      onStatus: (status) => statuses.push(status),
    }, runtime);

    expect(outcome.usedFallback).toBe(true);
    expect(outcome.engine).toBe("lite");
    expect(outcome.speech.sampleRate).toBe(24_000);
    expect(outcome.speech.samples.length).toBeGreaterThan(0);
    expect(fast.dispose).toHaveBeenCalledTimes(1);
    expect(lite.synthesize).toHaveBeenCalledTimes(1);
    expect(loadLite).toHaveBeenCalledTimes(1);
    expect(reasons[0]).toMatch(/438079896/);
    expect(downloads.at(-1)?.percent).toBe(0.5);
    expect(statuses).toEqual(["Starting the Lite engine"]);
  });

  it("does not touch Lite when Fast works", async () => {
    const fast = audibleSynth();
    const loadLite = vi.fn();
    const runtime: SpeechFallbackRuntime = {
      loadLite,
      generate: vi.fn(async () => speechResult()),
      dispose: vi.fn(),
    };
    const outcome = await generateSpeechWithFallback(loaded("fast", fast), SPEECH_OPTIONS, {}, runtime);
    expect(outcome).toEqual({ speech: expect.any(Object), engine: "fast", usedFallback: false });
    expect(loadLite).not.toHaveBeenCalled();
    expect(runtime.dispose).not.toHaveBeenCalled();
  });

  it("does not fall back for non-engine errors such as silence", async () => {
    const fast: SpeechSynth = {
      synthesize: async () => ({ audio: new Float32Array(12_000), samplingRate: 24_000 }),
      dispose: vi.fn(),
    };
    const loadLite = vi.fn();
    const runtime: SpeechFallbackRuntime = {
      loadLite,
      generate: (synth, options) => generateSpeech(synth, options),
      dispose: (synth) => synth.dispose?.(),
    };
    await expect(generateSpeechWithFallback(loaded("fast", fast), SPEECH_OPTIONS, {}, runtime)).rejects.toThrow(
      /no sound/i,
    );
    expect(loadLite).not.toHaveBeenCalled();
  });

  it("does not fall back for a Lite engine failure", async () => {
    const lite: SpeechSynth = {
      synthesize: async () => {
        throw new Error("Lite failed.");
      },
    };
    const loadLite = vi.fn();
    const runtime: SpeechFallbackRuntime = {
      loadLite,
      generate: (synth, options) => generateSpeech(synth, options),
      dispose: vi.fn(),
    };
    await expect(generateSpeechWithFallback(loaded("lite", lite), SPEECH_OPTIONS, {}, runtime)).rejects.toThrow(
      /Lite failed/,
    );
    expect(loadLite).not.toHaveBeenCalled();
  });

  it("does not fall back after the job was cancelled", async () => {
    const controller = new AbortController();
    controller.abort();
    const loadLite = vi.fn();
    const runtime: SpeechFallbackRuntime = {
      loadLite,
      generate: async () => {
        throw new SpeechEngineError("Speech generation failed on part 1 of 1.");
      },
      dispose: vi.fn(),
    };
    await expect(
      generateSpeechWithFallback(loaded("fast", audibleSynth()), { ...SPEECH_OPTIONS, signal: controller.signal }, {}, runtime),
    ).rejects.toSatisfy((error: unknown) => isAbortError(error));
    expect(loadLite).not.toHaveBeenCalled();
  });

  it("reports a clear error when Lite cannot start either", async () => {
    const fast = audibleSynth();
    const runtime: SpeechFallbackRuntime = {
      loadLite: async () => {
        throw new Error("network fetch failed");
      },
      generate: async () => {
        throw new SpeechEngineError("Speech generation failed on part 1 of 1.");
      },
      dispose: vi.fn(),
    };
    await expect(generateSpeechWithFallback(loaded("fast", fast), SPEECH_OPTIONS, {}, runtime)).rejects.toThrow(
      /could not start either.*could not be downloaded/i,
    );
  });

  it("reports both failures when Lite also stops while speaking", async () => {
    const fast: SpeechSynth = { synthesize: vi.fn(), dispose: vi.fn() };
    const lite = audibleSynth();
    let calls = 0;
    const runtime: SpeechFallbackRuntime = {
      loadLite: async () => loaded("lite", lite),
      generate: async () => {
        calls += 1;
        if (calls === 1) throw new SpeechEngineError("Fast stopped with error 438079896.");
        throw new Error("Lite crashed mid-sentence.");
      },
      dispose: (synth) => synth.dispose?.(),
    };
    await expect(generateSpeechWithFallback(loaded("fast", fast), SPEECH_OPTIONS, {}, runtime)).rejects.toThrow(
      /Lite engine also failed.*Lite crashed mid-sentence/,
    );
    expect(fast.dispose).toHaveBeenCalledTimes(1);
  });

  it("passes cancellation through when Lite is cancelled", async () => {
    const controller = new AbortController();
    let attempts = 0;
    const runtime: SpeechFallbackRuntime = {
      loadLite: async () => {
        controller.abort();
        return loaded("lite", audibleSynth());
      },
      generate: async () => {
        attempts += 1;
        if (attempts === 1) throw new SpeechEngineError("Fast stopped.");
        throw createAbortError("Generation cancelled.");
      },
      dispose: vi.fn(),
    };
    await expect(
      generateSpeechWithFallback(loaded("fast", audibleSynth()), { ...SPEECH_OPTIONS, signal: controller.signal }, {}, runtime),
    ).rejects.toSatisfy((error: unknown) => isAbortError(error) && /Generation cancelled/.test(String(error)));
  });
});
