const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"];
const RESERVED_WINDOWS_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** Format a byte count using binary units (1 KB = 1024 bytes). */
export function formatBytes(bytes: number, fractionDigits = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), BYTE_UNITS.length - 1);
  const value = bytes / 1024 ** exponent;
  const digits = exponent === 0 ? 0 : fractionDigits;
  return `${value.toFixed(digits)} ${BYTE_UNITS[exponent]}`;
}

/** Format seconds as m:ss (or h:mm:ss for long clips). */
export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds + 1e-6);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return `${minutes}:${String(secs).padStart(2, "0")}`;
}

/** Human-friendly length such as "1 min 20 sec". */
export function formatLength(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0 sec";
  const total = Math.round(seconds);
  if (total < 60) return `${total} sec`;
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return `${hours} hr ${rest} min`;
  }
  return secs === 0 ? `${minutes} min` : `${minutes} min ${secs} sec`;
}

/**
 * Reduce any file name to a short, safe base name for downloads.
 * Path parts, control characters, unsafe punctuation and leading dots are removed.
 */
export function fileBaseName(name: string): string {
  const leaf = (name.split(/[\\/]/).pop() ?? "").normalize("NFC");
  const lastDot = leaf.lastIndexOf(".");
  let base = lastDot > 0 ? leaf.slice(0, lastDot) : leaf;
  base = base
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^[.\s-]+/, "")
    .replace(/[.\s-]+$/, "");
  if (RESERVED_WINDOWS_NAMES.test(base)) base = `clip-${base}`;
  base = base.slice(0, 60).replace(/[.\s-]+$/, "");
  return base || "cometflow";
}

/** Build the download name. The voice part is limited to letters, digits and dashes. */
export function downloadFileName(videoName: string, voiceName: string, extension: "webm" | "mp4"): string {
  const voice =
    voiceName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "voice";
  const safeExtension = extension === "mp4" ? "mp4" : "webm";
  return `${fileBaseName(videoName)}-dub-${voice}.${safeExtension}`;
}

/** Turn a decimal MB figure into bytes. */
export function megabytesToBytes(mb: number): number {
  return Math.round(mb * 1_000_000);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
