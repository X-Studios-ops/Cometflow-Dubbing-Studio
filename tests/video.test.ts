import { describe, expect, it } from "vitest";
import { fitExportSize } from "../src/lib/video";

describe("fitExportSize", () => {
  it("keeps small videos at their own size", () => {
    expect(fitExportSize(1280, 720)).toEqual({ width: 1280, height: 720 });
    expect(fitExportSize(640, 360)).toEqual({ width: 640, height: 360 });
  });

  it("scales 4K landscape video down to 1080p", () => {
    expect(fitExportSize(3840, 2160)).toEqual({ width: 1920, height: 1080 });
  });

  it("limits the long edge of portrait video", () => {
    expect(fitExportSize(2160, 3840)).toEqual({ width: 1080, height: 1920 });
    expect(fitExportSize(1080, 1920)).toEqual({ width: 1080, height: 1920 });
  });

  it("always returns even dimensions within the limit", () => {
    const size = fitExportSize(1001, 777, 500);
    expect(size.width % 2).toBe(0);
    expect(size.height % 2).toBe(0);
    expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(500);
    expect(size.width / size.height).toBeCloseTo(1001 / 777, 1);
  });

  it("falls back to 720p for missing dimensions", () => {
    expect(fitExportSize(0, 0)).toEqual({ width: 1280, height: 720 });
    expect(fitExportSize(Number.NaN, 720)).toEqual({ width: 1280, height: 720 });
  });
});
