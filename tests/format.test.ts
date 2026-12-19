import { describe, expect, it } from "vitest";
import { clamp, downloadFileName, fileBaseName, formatBytes, formatClock, formatLength, megabytesToBytes } from "../src/lib/format";

describe("formatBytes", () => {
  it("formats zero and small values", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(-10)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
  });

  it("formats megabytes and gigabytes", () => {
    expect(formatBytes(1024 * 1024)).toBe("1.0 MB");
    expect(formatBytes(92_000_000)).toBe("87.7 MB");
    expect(formatBytes(2 * 1024 ** 3)).toBe("2.0 GB");
    expect(formatBytes(1024 * 1024, 0)).toBe("1 MB");
  });

  it("handles invalid input", () => {
    expect(formatBytes(Number.NaN)).toBe("0 B");
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe("0 B");
  });
});

describe("formatClock", () => {
  it("formats minutes and seconds", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(7)).toBe("0:07");
    expect(formatClock(65.9)).toBe("1:05");
    expect(formatClock(3599)).toBe("59:59");
    expect(formatClock(3600)).toBe("1:00:00");
    expect(formatClock(3661)).toBe("1:01:01");
  });

  it("handles invalid values", () => {
    expect(formatClock(-4)).toBe("0:00");
    expect(formatClock(Number.NaN)).toBe("0:00");
    expect(formatClock(Number.POSITIVE_INFINITY)).toBe("0:00");
  });
});

describe("formatLength", () => {
  it("uses words for short and long durations", () => {
    expect(formatLength(0)).toBe("0 sec");
    expect(formatLength(45)).toBe("45 sec");
    expect(formatLength(60)).toBe("1 min");
    expect(formatLength(80)).toBe("1 min 20 sec");
    expect(formatLength(3600)).toBe("1 hr 0 min");
    expect(formatLength(3990)).toBe("1 hr 6 min");
  });
});

describe("fileBaseName", () => {
  it("removes only the last extension", () => {
    expect(fileBaseName("my clip.v2.final.mp4")).toBe("my clip.v2.final");
    expect(fileBaseName("video.webm")).toBe("video");
    expect(fileBaseName("no-extension")).toBe("no-extension");
  });

  it("drops folder paths and unsafe characters", () => {
    expect(fileBaseName("../../etc/passwd.mp4")).toBe("passwd");
    expect(fileBaseName("C:\\Users\\me\\clip.webm")).toBe("clip");
    expect(fileBaseName("a/b:c*d?.mp4")).toBe("b-c-d");
    expect(fileBaseName("bad\u0000name\u001f.mp4")).toBe("badname");
    expect(fileBaseName("   ")).toBe("cometflow");
    expect(fileBaseName("..mp4")).toBe("cometflow");
  });

  it("avoids reserved Windows device names and very long names", () => {
    expect(fileBaseName("CON.mp4")).toBe("clip-CON");
    expect(fileBaseName("com1.webm")).toBe("clip-com1");
    expect(fileBaseName("x".repeat(200) + ".mp4")).toHaveLength(60);
  });
});

describe("downloadFileName", () => {
  it("builds a safe name from the video, voice and output extension", () => {
    expect(downloadFileName("../../My Clip?.MP4", "Heart", "webm")).toBe("My Clip-dub-heart.webm");
    expect(downloadFileName("clip.webm", "Bella", "mp4")).toBe("clip-dub-bella.mp4");
  });

  it("contains no path separators, control characters or unsafe punctuation", () => {
    const name = downloadFileName("C:\\temp\\..\\a/b:c*d?.mp4\u0000", "A/B:C*", "webm");
    expect(name).toMatch(/^[^\\/:*?"<>|\u0000-\u001f]+$/);
    expect(name.endsWith(".webm")).toBe(true);
    expect(name).not.toContain("..");
  });

  it("falls back to safe words for empty or odd inputs", () => {
    expect(downloadFileName("   ", "!!!", "webm")).toBe("cometflow-dub-voice.webm");
  });
});

describe("unit helpers", () => {
  it("converts decimal megabytes and clamps values", () => {
    expect(megabytesToBytes(92)).toBe(92_000_000);
    expect(megabytesToBytes(1.5)).toBe(1_500_000);
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
  });
});
