import { describe, expect, it } from "vitest";
import {
  MAX_SCRIPT_FILE_BYTES,
  MAX_VIDEO_BYTES,
  isLargeVideo,
  parseScriptFileText,
  readScriptFile,
  validateScriptFileMeta,
  validateVideoDuration,
  validateVideoFile,
} from "../src/lib/files";

function video(name: string, type: string, size = 1024) {
  return { name, type, size };
}

function scriptFile(name: string, type: string, content: string): File {
  return {
    name,
    type,
    size: new TextEncoder().encode(content).length,
    text: async () => content,
  } as unknown as File;
}

describe("validateVideoFile", () => {
  it("accepts MP4 and WebM files with a matching MIME type", () => {
    expect(validateVideoFile(video("clip.mp4", "video/mp4"))).toEqual({ ok: true });
    expect(validateVideoFile(video("clip.WEBM", "video/webm"))).toEqual({ ok: true });
    expect(validateVideoFile(video("clip.mp4", "Video/MP4", MAX_VIDEO_BYTES))).toEqual({ ok: true });
  });

  it("accepts a MIME type with parameters", () => {
    expect(validateVideoFile(video("clip.webm", "video/webm; codecs=vp9"))).toEqual({ ok: true });
  });

  it("rejects empty and nameless files", () => {
    expect(validateVideoFile(video("clip.mp4", "video/mp4", 0))).toMatchObject({ ok: false });
    expect(validateVideoFile(video("clip.mp4", "video/mp4", 0))).toHaveProperty("error", expect.stringMatching(/empty/i));
    expect(validateVideoFile(video("   ", "video/mp4"))).toMatchObject({ ok: false });
  });

  it("rejects unsupported extensions even when the MIME type looks like video", () => {
    for (const name of ["clip.mov", "clip.avi", "clip.mkv", "clip", "clip.mp4.exe", "clip.mp4.txt"]) {
      const result = validateVideoFile(video(name, "video/mp4"));
      expect(result.ok, name).toBe(false);
    }
    expect(validateVideoFile(video("clip.mov", "video/quicktime"))).toHaveProperty(
      "error",
      expect.stringMatching(/not supported/i),
    );
  });

  it("rejects MIME types that do not match the extension", () => {
    expect(validateVideoFile(video("clip.mp4", "video/webm"))).toHaveProperty(
      "error",
      expect.stringMatching(/do not match/i),
    );
    expect(validateVideoFile(video("clip.webm", "video/mp4"))).toMatchObject({ ok: false });
    expect(validateVideoFile(video("clip.mp4", "text/plain"))).toMatchObject({ ok: false });
    expect(validateVideoFile(video("clip.mp4", ""))).toHaveProperty("error", expect.stringMatching(/do not match/i));
  });

  it("enforces the 1 GB size limit", () => {
    const over = validateVideoFile(video("clip.mp4", "video/mp4", MAX_VIDEO_BYTES + 1));
    expect(over.ok).toBe(false);
    expect(over).toHaveProperty("error", expect.stringMatching(/limit is 1 GB/i));
    expect(validateVideoFile(video("clip.mp4", "video/mp4", MAX_VIDEO_BYTES))).toEqual({ ok: true });
  });

  it("flags large files above 300 MB for a warning", () => {
    expect(isLargeVideo(300 * 1024 * 1024)).toBe(false);
    expect(isLargeVideo(300 * 1024 * 1024 + 1)).toBe(true);
    expect(isLargeVideo(Number.NaN)).toBe(false);
  });
});

describe("validateVideoDuration", () => {
  it("accepts clips from 1 second to 10 minutes", () => {
    expect(validateVideoDuration(1)).toBeNull();
    expect(validateVideoDuration(42.5)).toBeNull();
    expect(validateVideoDuration(600)).toBeNull();
  });

  it("rejects clips that are too short or unreadable", () => {
    for (const value of [0, -3, 0.4, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(validateVideoDuration(value), String(value)).toMatch(/readable length|shorter than 1 second/i);
    }
  });

  it("rejects clips longer than 10 minutes with the length and limit", () => {
    const message = validateVideoDuration(601);
    expect(message).toMatch(/10:01/);
    expect(message).toMatch(/10 minutes/i);
  });
});

describe("script file validation", () => {
  it("accepts a plain TXT file within the size limit", () => {
    expect(validateScriptFileMeta(scriptFile("script.txt", "text/plain", "Hello there."))).toEqual({ ok: true });
    expect(validateScriptFileMeta(scriptFile("script.TXT", "text/plain; charset=utf-8", "Hi."))).toEqual({ ok: true });
  });

  it("rejects empty, wrong-type and oversized script files", () => {
    expect(validateScriptFileMeta(scriptFile("script.txt", "text/plain", ""))).toHaveProperty(
      "error",
      expect.stringMatching(/empty/i),
    );
    expect(validateScriptFileMeta(scriptFile("script.rtf", "text/plain", "Hi."))).toHaveProperty(
      "error",
      expect.stringMatching(/not supported/i),
    );
    expect(validateScriptFileMeta(scriptFile("script.txt", "application/pdf", "Hi."))).toHaveProperty(
      "error",
      expect.stringMatching(/not plain text/i),
    );
    expect(validateScriptFileMeta(scriptFile("script.txt", "", "Hi."))).toMatchObject({ ok: false });
    const big = { name: "script.txt", type: "text/plain", size: MAX_SCRIPT_FILE_BYTES + 1 };
    expect(validateScriptFileMeta(big)).toHaveProperty("error", expect.stringMatching(/64 KB/i));
  });

  it("normalizes line endings and a byte-order mark", () => {
    expect(parseScriptFileText("\uFEFFHello\r\nworld\rnext")).toEqual({ ok: true, text: "Hello\nworld\nnext" });
  });

  it("rejects empty, binary, wordless and overlong script text", () => {
    expect(parseScriptFileText(" \n\t ")).toHaveProperty("error", expect.stringMatching(/empty/i));
    expect(parseScriptFileText("Hello\u0000world")).toHaveProperty("error", expect.stringMatching(/not plain text/i));
    expect(parseScriptFileText("--- !!! ???")).toHaveProperty("error", expect.stringMatching(/no words/i));
    const long = "a".repeat(2501);
    expect(parseScriptFileText(long)).toHaveProperty("error", expect.stringMatching(/2,501 characters.*limit is 2,500/i));
    expect(parseScriptFileText("a".repeat(2500))).toMatchObject({ ok: true });
  });

  it("reads a valid file without throwing", async () => {
    await expect(readScriptFile(scriptFile("script.txt", "text/plain", "Hello there."))).resolves.toEqual({
      ok: true,
      text: "Hello there.",
    });
  });

  it("returns a clear error when the file cannot be read", async () => {
    const unreadable = {
      name: "script.txt",
      type: "text/plain",
      size: 12,
      text: async () => {
        throw new Error("decode failed");
      },
    } as unknown as File;
    await expect(readScriptFile(unreadable)).resolves.toEqual({
      ok: false,
      error: expect.stringMatching(/could not be read/i),
    });
  });
});
