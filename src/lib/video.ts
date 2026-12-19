import fixWebmDuration from "fix-webm-duration";
import { extensionForMimeType, type ExportExtension } from "./capabilities";
import { createAbortError } from "./tts";

/** Maximum length of the long edge of the exported video. */
export const MAX_EXPORT_EDGE = 1920;
export const EXPORT_FPS = 30;

export interface ExportProgress {
  currentTime: number;
  duration: number;
  percent: number;
}

export interface ExportOptions {
  videoUrl: string;
  audioSamples: Float32Array;
  sampleRate: number;
  mimeType: string;
  signal?: AbortSignal;
  onProgress?: (progress: ExportProgress) => void;
}

export interface ExportResult {
  blob: Blob;
  sizeBytes: number;
  mimeType: string;
  extension: ExportExtension;
  duration: number;
  width: number;
  height: number;
}

/** Scale a video down so its long edge is at most maxEdge, keeping even dimensions. */
export function fitExportSize(
  width: number,
  height: number,
  maxEdge = MAX_EXPORT_EDGE,
): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 1280, height: 720 };
  }
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const even = (value: number) => Math.max(2, Math.round((value * scale) / 2) * 2);
  return { width: even(width), height: even(height) };
}

function exportBitrate(width: number, height: number): number {
  const pixels = width * height;
  if (pixels >= 1920 * 1080) return 6_000_000;
  if (pixels >= 1280 * 720) return 4_000_000;
  return 2_500_000;
}

function requireBrowserApis(): void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("Video export only works in a browser.");
  }
  if (typeof window.MediaRecorder === "undefined") {
    throw new Error("This browser does not support MediaRecorder, so it cannot record a dubbed video.");
  }
  if (typeof HTMLCanvasElement === "undefined" || typeof HTMLCanvasElement.prototype.captureStream !== "function") {
    throw new Error("This browser cannot capture video frames from a canvas.");
  }
}

function waitForMetadata(video: HTMLVideoElement, timeoutMs = 20_000): Promise<void> {
  if (video.readyState >= 1) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const controller = new AbortController();
    const finish = (error?: Error) => {
      controller.abort();
      window.clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    const timer = window.setTimeout(
      () => finish(new Error("The video took too long to load. Try a smaller file or another format.")),
      timeoutMs,
    );
    video.addEventListener("loadedmetadata", () => finish(), { once: true, signal: controller.signal });
    video.addEventListener(
      "error",
      () => finish(new Error("This browser cannot read the video. Try an MP4 (H.264) or WebM file.")),
      { once: true, signal: controller.signal },
    );
  });
}

/**
 * Some WebM files made by MediaRecorder report an infinite duration until the
 * browser is pushed to the end. This asks for a far seek and reads the result.
 */
async function resolveDuration(video: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration;
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      video.removeEventListener("durationchange", check);
      video.removeEventListener("seeked", check);
      resolve();
    };
    const check = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) finish();
    };
    const timer = window.setTimeout(finish, 3500);
    video.addEventListener("durationchange", check);
    video.addEventListener("seeked", check);
    try {
      video.currentTime = 1e7;
    } catch {
      finish();
    }
  });
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration;
  throw new Error("This video has no readable length. Export it again as MP4, or try a shorter clip.");
}

/**
 * Re-record the source video on a canvas while playing the generated speech
 * into the same stream. This uses only browser APIs: no server, no ffmpeg.
 *
 * Recording happens in real time, so a one-minute video takes about one minute.
 */
export async function exportDubbedVideo(options: ExportOptions): Promise<ExportResult> {
  requireBrowserApis();
  if (options.signal?.aborted) throw createAbortError("Export cancelled.");

  const { videoUrl, audioSamples, sampleRate, mimeType, signal } = options;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("This browser cannot prepare the video canvas.");

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.setAttribute("playsinline", "");
  video.setAttribute("aria-hidden", "true");
  video.style.position = "fixed";
  video.style.left = "-9999px";
  video.style.top = "0";
  video.style.width = "2px";
  video.style.height = "2px";
  video.style.opacity = "0";
  video.src = videoUrl;
  document.body.appendChild(video);

  let audioCtx: AudioContext | null = null;
  let recorder: MediaRecorder | null = null;
  let canvasStream: MediaStream | null = null;
  let combinedStream: MediaStream | null = null;
  let audioSource: AudioBufferSourceNode | null = null;
  let drawHandle = 0;
  let ended = false;

  try {
    video.load();
    await waitForMetadata(video);
    if (!video.videoWidth || !video.videoHeight) {
      throw new Error("The video has no picture. Try another MP4 or WebM file.");
    }
    const duration = await resolveDuration(video);
    const size = fitExportSize(video.videoWidth, video.videoHeight);
    canvas.width = size.width;
    canvas.height = size.height;
    // Wait for the first decoded frame before drawing it onto the canvas.
    if (video.readyState < 2) {
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 5000);
        video.addEventListener(
          "loadeddata",
          () => {
            window.clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
      });
    }
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, size.width, size.height);
    if (video.readyState >= 2) ctx.drawImage(video, 0, 0, size.width, size.height);

    if (video.currentTime > 0.01) {
      video.currentTime = 0;
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 2000);
        video.addEventListener(
          "seeked",
          () => {
            window.clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
      });
    }

    canvasStream = canvas.captureStream(EXPORT_FPS);
    if (canvasStream.getVideoTracks().length === 0) {
      throw new Error("This browser did not provide a video track for export.");
    }

    const AudioCtor: typeof AudioContext | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) throw new Error("This browser does not support Web Audio, which is needed to mux the dub.");
    audioCtx = new AudioCtor();
    if (audioCtx.state === "suspended") {
      try {
        await audioCtx.resume();
      } catch {
        // The recorder can still capture a suspended destination in some browsers.
      }
    }

    const audioLength = Math.max(1, audioSamples.length);
    const audioBuffer = audioCtx.createBuffer(1, audioLength, sampleRate);
    // Copy into an ArrayBuffer-backed array so copyToChannel accepts it in every browser.
    const channel = new Float32Array(audioLength);
    if (audioSamples.length > 0) channel.set(audioSamples);
    audioBuffer.copyToChannel(channel, 0);
    const destination = audioCtx.createMediaStreamDestination();
    audioSource = audioCtx.createBufferSource();
    audioSource.buffer = audioBuffer;
    audioSource.connect(destination);

    combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...destination.stream.getAudioTracks(),
    ]);

    recorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond: exportBitrate(size.width, size.height),
      audioBitsPerSecond: 128_000,
    });

    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
    };
    const stopped = new Promise<void>((resolve, reject) => {
      recorder!.onstop = () => resolve();
      recorder!.onerror = () =>
        reject(new Error("The browser's video recorder stopped with an error. Try a smaller file or another browser."));
    });
    // Avoid an unhandled rejection if playback fails first and `stopped` is never awaited.
    stopped.catch(() => undefined);

    const drawFrame = () => {
      if (ended) return;
      if (video.readyState >= 2) {
        ctx.drawImage(video, 0, 0, size.width, size.height);
        const current = Math.min(video.currentTime, duration);
        options.onProgress?.({
          currentTime: current,
          duration,
          percent: Math.min(100, Math.round((current / duration) * 100)),
        });
      }
      drawHandle = window.requestAnimationFrame(drawFrame);
    };

    const playbackDone = new Promise<void>((resolve, reject) => {
      const controller = new AbortController();
      const cleanup = () => controller.abort();
      if (signal?.aborted) {
        reject(createAbortError("Export cancelled."));
        return;
      }
      const fail = (error: Error) => {
        cleanup();
        reject(error);
      };
      video.addEventListener(
        "ended",
        () => {
          cleanup();
          resolve();
        },
        { once: true, signal: controller.signal },
      );
      video.addEventListener(
        "error",
        () =>
          fail(
            new Error(
              "The video stopped playing before the end. The file may be damaged, or it uses a codec this browser cannot read.",
            ),
          ),
        { once: true, signal: controller.signal },
      );
      recorder!.addEventListener(
        "error",
        () => fail(new Error("The browser's video recorder failed while recording.")),
        { once: true, signal: controller.signal },
      );
      signal?.addEventListener(
        "abort",
        () => {
          cleanup();
          reject(createAbortError("Export cancelled."));
        },
        { once: true, signal: controller.signal },
      );
    });

    recorder.start(1000);
    drawHandle = window.requestAnimationFrame(drawFrame);
    audioSource.start(0);
    try {
      await video.play();
    } catch {
      throw new Error(
        "The browser could not start video playback for export. Press Generate dub again, or try another browser.",
      );
    }

    await playbackDone;

    ended = true;
    window.cancelAnimationFrame(drawHandle);
    if (video.readyState >= 2) ctx.drawImage(video, 0, 0, size.width, size.height);
    if (recorder.state !== "inactive") recorder.stop();
    await stopped;

    options.onProgress?.({ currentTime: duration, duration, percent: 100 });

    if (signal?.aborted) throw createAbortError("Export cancelled.");

    const reportedMime = recorder.mimeType || mimeType;
    const lowerMime = reportedMime.toLowerCase();
    // Chrome can report Matroska for a WebM recording. Label it WebM so players
    // and the download attribute see a format they recognise.
    const normalizedMime = lowerMime.includes("mp4")
      ? reportedMime
      : lowerMime.includes("webm")
        ? reportedMime
        : "video/webm";
    const rawBlob = new Blob(chunks, { type: normalizedMime });
    if (rawBlob.size === 0) {
      throw new Error("The video recorder returned an empty file. Try a smaller clip or another browser.");
    }
    const isMp4 = normalizedMime.toLowerCase().includes("mp4");
    let blob = rawBlob;
    if (!isMp4 && typeof Blob !== "undefined") {
      try {
        // MediaRecorder leaves the WebM duration out of its header, which makes
        // players show an endless timeline. This adds the real length back.
        const fixed = await fixWebmDuration(rawBlob, Math.round(duration * 1000), { logger: false });
        if (fixed instanceof Blob && fixed.size >= rawBlob.size) {
          blob = fixed.type ? fixed : new Blob([fixed], { type: normalizedMime });
        }
      } catch {
        // The video still plays without the patch, so keep the recording.
      }
    }
    const extension = isMp4 ? "mp4" : extensionForMimeType(mimeType);

    return {
      blob,
      sizeBytes: blob.size,
      mimeType: normalizedMime,
      extension,
      duration,
      width: size.width,
      height: size.height,
    };
  } finally {
    ended = true;
    if (drawHandle) window.cancelAnimationFrame(drawHandle);
    try {
      if (!video.paused) video.pause();
    } catch {
      // Ignore pause errors during cleanup.
    }
    try {
      audioSource?.stop();
    } catch {
      // The source may already have ended.
    }
    try {
      if (recorder && recorder.state !== "inactive") recorder.stop();
    } catch {
      // Ignore stop errors during cleanup.
    }
    canvasStream?.getTracks().forEach((track) => track.stop());
    combinedStream?.getTracks().forEach((track) => track.stop());
    if (audioCtx && audioCtx.state !== "closed") {
      try {
        await audioCtx.close();
      } catch {
        // Ignore close errors during cleanup.
      }
    }
    video.removeAttribute("src");
    try {
      video.load();
    } catch {
      // Ignore unload errors during cleanup.
    }
    video.remove();
  }
}
