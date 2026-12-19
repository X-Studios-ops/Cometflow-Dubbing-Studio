import { describe, expect, it } from "vitest";
import { chooseExportMimeType, extensionForMimeType } from "../src/lib/capabilities";

describe("chooseExportMimeType", () => {
  it("prefers WebM with VP9 and Opus when everything is supported", () => {
    expect(chooseExportMimeType(() => true)).toEqual({
      mimeType: "video/webm;codecs=vp9,opus",
      extension: "webm",
    });
  });

  it("falls back to VP8 and then plain WebM", () => {
    expect(chooseExportMimeType((type) => type === "video/webm;codecs=vp8,opus" || type === "video/webm")).toEqual({
      mimeType: "video/webm;codecs=vp8,opus",
      extension: "webm",
    });
    expect(chooseExportMimeType((type) => type === "video/webm")).toEqual({
      mimeType: "video/webm",
      extension: "webm",
    });
  });

  it("uses MP4 when WebM is not supported", () => {
    expect(chooseExportMimeType((type) => type.startsWith("video/mp4"))).toEqual({
      mimeType: "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      extension: "mp4",
    });
    expect(chooseExportMimeType((type) => type === "video/mp4")).toEqual({
      mimeType: "video/mp4",
      extension: "mp4",
    });
  });

  it("returns null when nothing is supported and survives throwing checks", () => {
    expect(chooseExportMimeType(() => false)).toBeNull();
    expect(
      chooseExportMimeType((type) => {
        if (type.includes("vp9")) throw new Error("bad type");
        return type === "video/mp4";
      }),
    ).toEqual({ mimeType: "video/mp4", extension: "mp4" });
  });
});

describe("extensionForMimeType", () => {
  it("maps recorder MIME types to file extensions", () => {
    expect(extensionForMimeType("video/webm;codecs=vp9,opus")).toBe("webm");
    expect(extensionForMimeType("video/mp4;codecs=avc1.42E01E,mp4a.40.2")).toBe("mp4");
    expect(extensionForMimeType("")).toBe("webm");
  });
});
