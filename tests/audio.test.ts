import { describe, expect, it } from "vitest";
import {
  applyPitch,
  concatWithSilence,
  decorativeWaveHeights,
  encodeWav,
  hasAudibleSpeech,
  peakAmplitude,
  sanitizeSamples,
  speedForPitch,
} from "../src/lib/audio";

describe("concatWithSilence", () => {
  it("inserts the gap only between chunks", () => {
    const result = concatWithSilence([new Float32Array([1, 2]), new Float32Array([3])], 10, 0.2);
    expect(Array.from(result)).toEqual([1, 2, 0, 0, 3]);
  });

  it("returns a copy for a single chunk and empty output for none", () => {
    const chunk = new Float32Array([0.5, -0.5]);
    const result = concatWithSilence([chunk], 24000);
    expect(Array.from(result)).toEqual([0.5, -0.5]);
    expect(result).not.toBe(chunk);
    expect(concatWithSilence([], 24000).length).toBe(0);
  });

  it("skips empty chunks", () => {
    const result = concatWithSilence([new Float32Array(0), new Float32Array([1]), new Float32Array([])], 10, 0.1);
    expect(Array.from(result)).toEqual([1]);
  });
});

describe("applyPitch", () => {
  it("returns a copy when no shift is requested", () => {
    const input = new Float32Array([0.1, 0.2]);
    const output = applyPitch(input, 0);
    expect(Array.from(output)).toEqual(Array.from(input));
    expect(output).not.toBe(input);
  });

  it("shortens audio as pitch rises and lengthens it as pitch falls", () => {
    const upRatio = 2 ** (3 / 12);
    const up = applyPitch(new Float32Array([0, 10, 20, 30, 40, 50, 60, 70]), 3);
    expect(up.length).toBe(Math.floor(8 / upRatio));
    expect(up[1]).toBeCloseTo(10 * upRatio, 4);
    expect(up[2]).toBeCloseTo(20 * upRatio, 4);

    const downRatio = 2 ** (-3 / 12);
    const down = applyPitch(new Float32Array([0, 10, 20, 30, 40, 50]), -3);
    expect(down.length).toBe(Math.floor(6 / downRatio));
    expect(down[1]).toBeCloseTo(10 * downRatio, 4);
    expect(down[5]).toBeGreaterThan(40);
  });

  it("clamps extreme shifts to the supported range", () => {
    const input = new Float32Array([0, 1, 2, 3, 4, 5]);
    expect(applyPitch(input, 99)).toEqual(applyPitch(input, 3));
    expect(applyPitch(input, -99)).toEqual(applyPitch(input, -3));
  });

  it("compensates the model speed so final timing stays on target", () => {
    const ratio = 2 ** (3 / 12);
    expect(speedForPitch(1, 3)).toBeCloseTo(1 / ratio, 6);
    expect(speedForPitch(1, -3)).toBeCloseTo(1 / (2 ** (-3 / 12)), 6);
    expect(speedForPitch(1, 0)).toBe(1);
  });
});

describe("sample checks", () => {
  it("cleans non-finite values and clamps the range", () => {
    const input = new Float32Array([2, -2, Number.NaN, Number.POSITIVE_INFINITY, 0.25]);
    expect(Array.from(sanitizeSamples(input))).toEqual([1, -1, 0, 0, 0.25]);
  });

  it("measures peaks and decides whether speech is audible", () => {
    expect(peakAmplitude(new Float32Array([0, -0.5, 0.2]))).toBe(0.5);
    expect(peakAmplitude(new Float32Array([Number.NaN]))).toBe(0);
    expect(hasAudibleSpeech(new Float32Array(10))).toBe(false);
    expect(hasAudibleSpeech(new Float32Array([0, 0.01, 0]))).toBe(true);
  });
});

describe("encodeWav", () => {
  it("writes a valid 16-bit mono PCM header and samples", () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const buffer = encodeWav(samples, 24000);
    const view = new DataView(buffer);
    const text = (offset: number, length: number) =>
      Array.from({ length }, (_, index) => String.fromCharCode(view.getUint8(offset + index))).join("");

    expect(buffer.byteLength).toBe(44 + samples.length * 2);
    expect(text(0, 4)).toBe("RIFF");
    expect(view.getUint32(4, true)).toBe(36 + samples.length * 2);
    expect(text(8, 4)).toBe("WAVE");
    expect(text(12, 4)).toBe("fmt ");
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(24000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(text(36, 4)).toBe("data");
    expect(view.getUint32(40, true)).toBe(samples.length * 2);

    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBe(16384);
    expect(view.getInt16(48, true)).toBe(-16384);
    expect(view.getInt16(50, true)).toBe(32767);
    expect(view.getInt16(52, true)).toBe(-32768);
  });
});

describe("decorativeWaveHeights", () => {
  it("returns a stable set of usable heights", () => {
    const first = decorativeWaveHeights(24);
    const second = decorativeWaveHeights(24);
    expect(first).toEqual(second);
    expect(first).toHaveLength(24);
    expect(first.every((height) => height > 0.05 && height <= 1)).toBe(true);
  });
});
