export type ExportExtension = "webm" | "mp4";

export interface BrowserCapabilities {
  wasm: boolean;
  webgpu: boolean;
  mediaRecorder: boolean;
  canvasCapture: boolean;
  /** MIME type to give MediaRecorder, or null when video export is unavailable. */
  exportMimeType: string | null;
  exportExtension: ExportExtension | null;
  canExportVideo: boolean;
}

const MIME_CANDIDATES: { mimeType: string; extension: ExportExtension }[] = [
  { mimeType: "video/webm;codecs=vp9,opus", extension: "webm" },
  { mimeType: "video/webm;codecs=vp8,opus", extension: "webm" },
  { mimeType: "video/webm", extension: "webm" },
  { mimeType: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", extension: "mp4" },
  { mimeType: "video/mp4", extension: "mp4" },
];

/**
 * Pick the first container/codec pair the browser can record.
 * Kept pure so it can be tested without a browser.
 */
export function chooseExportMimeType(
  isSupported: (mimeType: string) => boolean,
  candidates = MIME_CANDIDATES,
): { mimeType: string; extension: ExportExtension } | null {
  for (const candidate of candidates) {
    try {
      if (isSupported(candidate.mimeType)) return candidate;
    } catch {
      // Some browsers throw for unknown MIME types. Try the next candidate.
    }
  }
  return null;
}

/** Extension for a MediaRecorder MIME type reported after recording starts. */
export function extensionForMimeType(mimeType: string): ExportExtension {
  return mimeType.toLowerCase().includes("mp4") ? "mp4" : "webm";
}

function detectWasm(): boolean {
  try {
    if (typeof WebAssembly !== "object" || typeof WebAssembly.instantiate !== "function") return false;
    // Smallest valid Wasm module: magic number + version 1.
    new WebAssembly.Module(new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]));
    return true;
  } catch {
    return false;
  }
}

type NavigatorWithGpu = Navigator & {
  gpu?: { requestAdapter?: () => Promise<unknown> };
};

async function detectWebGpu(): Promise<boolean> {
  if (typeof navigator === "undefined") return false;
  const gpu = (navigator as NavigatorWithGpu).gpu;
  if (!gpu || typeof gpu.requestAdapter !== "function") return false;
  try {
    return Boolean(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

/** Check what this browser can do. Never throws. */
export async function detectCapabilities(): Promise<BrowserCapabilities> {
  const hasWindow = typeof window !== "undefined";
  const wasm = detectWasm();
  const webgpu = await detectWebGpu();
  const mediaRecorder = hasWindow && typeof window.MediaRecorder !== "undefined";
  const canvasCapture =
    hasWindow && typeof HTMLCanvasElement !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function";

  let chosen: { mimeType: string; extension: ExportExtension } | null = null;
  if (mediaRecorder) {
    chosen = chooseExportMimeType((mimeType) => window.MediaRecorder.isTypeSupported(mimeType));
  }

  return {
    wasm,
    webgpu,
    mediaRecorder,
    canvasCapture,
    exportMimeType: chosen?.mimeType ?? null,
    exportExtension: chosen?.extension ?? null,
    canExportVideo: Boolean(mediaRecorder && canvasCapture && chosen),
  };
}
