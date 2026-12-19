import { formatBytes, formatClock } from "./format";
import { MAX_SCRIPT_CHARS } from "./script";

/** Hard limits for one dub. */
export const MAX_VIDEO_BYTES = 1024 * 1024 * 1024;
export const LARGE_VIDEO_BYTES = 300 * 1024 * 1024;
export const MAX_VIDEO_DURATION_SECONDS = 600;
export const MIN_VIDEO_DURATION_SECONDS = 1;
export const MAX_SCRIPT_FILE_BYTES = 64 * 1024;

export const VIDEO_ACCEPT = ".mp4,.webm,video/mp4,video/webm";
export const SCRIPT_ACCEPT = ".txt,text/plain";

export interface FileLike {
  name: string;
  type: string;
  size: number;
}

export type FileCheck = { ok: true } | { ok: false; error: string };
export type ScriptReadResult = { ok: true; text: string } | { ok: false; error: string };

const VIDEO_MIME_BY_EXTENSION: Record<string, string> = {
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

function extensionOf(name: string): string {
  const leaf = name.split(/[\\/]/).pop() ?? "";
  const dot = leaf.lastIndexOf(".");
  return dot > 0 ? leaf.slice(dot).toLowerCase() : "";
}

function normalizeMime(type: string): string {
  return (type || "").split(";")[0].trim().toLowerCase();
}

/**
 * Check a chosen video before it is loaded into memory. Both the file
 * extension and the browser-reported MIME type must agree with MP4 or WebM.
 */
export function validateVideoFile(file: FileLike): FileCheck {
  if (!file.name || !file.name.trim()) {
    return fail("That video has no file name. Choose an MP4 or WebM file from your device.");
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return fail("That video file is empty (0 bytes). Choose a playable MP4 or WebM video.");
  }

  const extension = extensionOf(file.name);
  const expectedMime = VIDEO_MIME_BY_EXTENSION[extension];
  if (!expectedMime) {
    return fail("That file type is not supported. Choose an MP4 or WebM video (.mp4 or .webm).");
  }

  const actualMime = normalizeMime(file.type);
  if (actualMime !== expectedMime) {
    return fail(
      `This file's name and type do not match. A ${extension} file must report ${expectedMime}. Choose an unmodified MP4 or WebM video.`,
    );
  }

  if (file.size > MAX_VIDEO_BYTES) {
    return fail(
      `That video is ${formatBytes(file.size)}. The video limit is 1 GB. Trim or compress the clip, then try again.`,
    );
  }
  return { ok: true };
}

/** Returns a message when the video length is outside the allowed range. */
export function validateVideoDuration(seconds: number): string | null {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return "This video has no readable length. It may be damaged or use a codec this browser cannot read. Try another MP4 or WebM file.";
  }
  if (seconds < MIN_VIDEO_DURATION_SECONDS) {
    return "This video is shorter than 1 second. Add a longer clip and try again.";
  }
  if (seconds > MAX_VIDEO_DURATION_SECONDS) {
    return `This video runs ${formatClock(seconds)}. The limit is 10 minutes (10:00). Trim the clip and try again.`;
  }
  return null;
}

export function isLargeVideo(size: number): boolean {
  return Number.isFinite(size) && size > LARGE_VIDEO_BYTES;
}

/** Check the name, MIME type and size of a script file before reading it. */
export function validateScriptFileMeta(file: FileLike): FileCheck {
  if (!file.name || !file.name.trim()) {
    return fail("That script file has no file name. Choose a plain TXT file.");
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return fail("That script file is empty. Paste your script or choose a non-empty TXT file.");
  }
  if (extensionOf(file.name) !== ".txt") {
    return fail("That script file type is not supported. Save your script as a plain .txt file and try again.");
  }
  if (normalizeMime(file.type) !== "text/plain") {
    return fail("That script file is not plain text. Save it as a UTF-8 .txt file (text/plain) and try again.");
  }
  if (file.size > MAX_SCRIPT_FILE_BYTES) {
    return fail(
      `That script file is ${formatBytes(file.size)}. Script files must be 64 KB or smaller, and the script limit is ${MAX_SCRIPT_CHARS.toLocaleString("en-US")} characters.`,
    );
  }
  return { ok: true };
}

/** Turn readable text into a safe script, rejecting binary junk and overlong files. */
export function parseScriptFileText(raw: string): ScriptReadResult {
  const normalized = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  if (!normalized) {
    return fail("That script file is empty. Paste your script or choose a non-empty TXT file.");
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(normalized)) {
    return fail("That script file contains characters that are not plain text. Save it as a UTF-8 .txt file and try again.");
  }
  const chars = Array.from(normalized).length;
  if (chars > MAX_SCRIPT_CHARS) {
    return fail(
      `That script has ${chars.toLocaleString("en-US")} characters. The limit is ${MAX_SCRIPT_CHARS.toLocaleString("en-US")} characters. Shorten it and try again.`,
    );
  }
  if (!/[\p{L}\p{N}]/u.test(normalized)) {
    return fail("That script file has no words to speak. Add some text and try again.");
  }
  return { ok: true, text: normalized };
}

/** Validate and read a script file. Never throws. */
export async function readScriptFile(file: File): Promise<ScriptReadResult> {
  const meta = validateScriptFileMeta(file);
  if (!meta.ok) return meta;

  let raw: string;
  try {
    raw = await file.text();
  } catch {
    return fail("The script file could not be read. Check that it is a normal UTF-8 .txt file and try again.");
  }
  return parseScriptFileText(raw);
}
