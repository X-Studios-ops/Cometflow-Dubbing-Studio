import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import {
  DEFAULT_VOICE_ID,
  DEMO_SCRIPT,
  VOICES,
  accentLabel,
  getVoice,
  sampleLine,
  type Voice,
} from "../data/voices";
import { wavBlob } from "../lib/audio";
import { detectCapabilities, type BrowserCapabilities } from "../lib/capabilities";
import {
  MAX_VIDEO_DURATION_SECONDS,
  SCRIPT_ACCEPT,
  VIDEO_ACCEPT,
  isLargeVideo,
  readScriptFile,
  validateVideoDuration,
  validateVideoFile,
} from "../lib/files";
import { clamp, downloadFileName, formatBytes, formatClock, formatLength } from "../lib/format";
import { MAX_SCRIPT_CHARS, MAX_SPEED, MIN_SPEED, validateScript } from "../lib/script";
import {
  ENGINES,
  generateSpeechWithFallback,
  isAbortError,
  loadTts,
  releaseEngines,
  type EngineId,
} from "../lib/tts";
import { exportDubbedVideo } from "../lib/video";
import { BrandMark, BrandWordmark } from "./Brand";
import {
  CheckIcon,
  CloseIcon,
  DownloadIcon,
  FilmIcon,
  InfoIcon,
  LockIcon,
  SparkleIcon,
  TrashIcon,
  UploadIcon,
  VolumeIcon,
  WarningIcon,
} from "./Icons";
import { VoicePicker } from "./VoicePicker";

type JobStage = "idle" | "model" | "speech" | "export" | "done" | "error";

interface JobState {
  stage: JobStage;
  percent: number;
  title: string;
  detail: string;
}

interface Snapshot {
  script: string;
  voiceId: string;
  speed: number;
  pitch: number;
  engine: EngineId;
}

interface SampleState {
  status: "idle" | "loading" | "generating" | "ready" | "error";
  percent: number;
  message: string;
  url: string | null;
}

interface DubResult {
  videoUrl: string;
  fileName: string;
  mimeType: string;
  extension: "webm" | "mp4";
  sizeBytes: number;
  videoDuration: number;
  speechDuration: number;
  width: number;
  height: number;
  snapshot: Snapshot;
}

const IDLE_JOB: JobState = { stage: "idle", percent: 0, title: "", detail: "" };
const IDLE_SAMPLE: SampleState = { status: "idle", percent: 0, message: "", url: null };

const STAGE_STEPS = [
  { id: "model", label: "Engine" },
  { id: "speech", label: "Speech" },
  { id: "export", label: "Video" },
] as const;

const STAGE_ORDER: Record<JobStage, number> = { idle: 0, model: 0, speech: 1, export: 2, done: 3, error: 0 };

function snapshotsEqual(a: Snapshot, b: Snapshot): boolean {
  return (
    a.script === b.script &&
    a.voiceId === b.voiceId &&
    a.speed === b.speed &&
    a.pitch === b.pitch &&
    a.engine === b.engine
  );
}

function shorten(text: string, maxLength: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > maxLength ? `${clean.slice(0, maxLength - 1)}…` : clean;
}

function pitchLabel(pitch: number): string {
  if (pitch === 0) return "Original";
  const amount = Math.abs(pitch);
  return `${pitch > 0 ? "+" : "−"}${amount} semitone${amount === 1 ? "" : "s"}`;
}

function describeMime(mimeType: string, extension: "webm" | "mp4"): string {
  const mime = mimeType.toLowerCase();
  if (mime.includes("vp9")) return "WebM · VP9 video + Opus audio";
  if (mime.includes("vp8")) return "WebM · VP8 video + Opus audio";
  if (mime.includes("mp4") || mime.includes("avc")) return "MP4 · H.264 video + AAC audio";
  return extension === "mp4" ? "MP4 video" : "WebM video";
}

export function Studio() {
  // ------------------------------------------------------------ browser + files
  const [caps, setCaps] = useState<BrowserCapabilities | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [scriptFileMessage, setScriptFileMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  // ------------------------------------------------------------ inputs
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoMeta, setVideoMeta] = useState<{ duration: number; width: number; height: number } | null>(null);
  const [script, setScript] = useState("");
  const [scriptAttempted, setScriptAttempted] = useState(false);
  const [voiceId, setVoiceId] = useState(DEFAULT_VOICE_ID);
  const [speed, setSpeed] = useState(1);
  const [pitch, setPitch] = useState(0);
  const [engine, setEngine] = useState<EngineId>("lite");
  const [modelNotice, setModelNotice] = useState<string | null>(null);

  // ------------------------------------------------------------ outputs
  const [sample, setSample] = useState<SampleState>(IDLE_SAMPLE);
  const [job, setJob] = useState<JobState>(IDLE_JOB);
  const [jobError, setJobError] = useState<string | null>(null);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);
  const [result, setResult] = useState<DubResult | null>(null);

  // ------------------------------------------------------------ refs
  const videoInputRef = useRef<HTMLInputElement>(null);
  const scriptFileInputRef = useRef<HTMLInputElement>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const scriptRef = useRef<HTMLTextAreaElement>(null);
  const sampleAudioRef = useRef<HTMLAudioElement>(null);
  const videoUrlRef = useRef<string | null>(null);
  const sampleUrlRef = useRef<string | null>(null);
  const resultUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const jobIdRef = useRef(0);
  const sampleJobRef = useRef(0);

  const busy = job.stage === "model" || job.stage === "speech" || job.stage === "export";
  const sampleBusy = sample.status === "loading" || sample.status === "generating";
  const controlsLocked = busy || sampleBusy;

  // ------------------------------------------------------------ derived values
  const selectedVoice: Voice = useMemo(() => getVoice(voiceId) ?? VOICES[0], [voiceId]);
  const scriptCheck = useMemo(() => validateScript(script, speed), [script, speed]);
  const currentSnapshot: Snapshot = useMemo(
    () => ({
      script: script.trim(),
      voiceId,
      speed,
      pitch: clamp(pitch, -3, 3),
      engine,
    }),
    [script, voiceId, speed, pitch, engine],
  );
  const stale = Boolean(result && !snapshotsEqual(result.snapshot, currentSnapshot));
  const overLimit = scriptCheck.chars > MAX_SCRIPT_CHARS;
  const showScriptError = Boolean(scriptCheck.error) && (script.trim().length > 0 || scriptAttempted);
  const canRun = Boolean(caps?.wasm && caps?.canExportVideo);
  const largeFile = Boolean(videoFile && isLargeVideo(videoFile.size));

  const durationNote = useMemo(() => {
    if (!videoMeta || !scriptCheck.ok) return null;
    const videoDuration = videoMeta.duration;
    if (!Number.isFinite(videoDuration) || videoDuration <= 0) return null;
    const speechDuration = scriptCheck.estimatedSeconds;
    if (speechDuration > videoDuration + 1) {
      return {
        kind: "warn" as const,
        text: `Your script looks longer than the video: about ${formatClock(speechDuration)} of speech for a ${formatClock(videoDuration)} clip. The dub will be cut off when the video ends. Raise the speed or shorten the script.`,
      };
    }
    if (videoDuration - speechDuration > Math.max(3, videoDuration * 0.3)) {
      return {
        kind: "info" as const,
        text: `Your script looks shorter than the video: about ${formatClock(speechDuration)} of speech for a ${formatClock(videoDuration)} clip. The rest of the video will be silent.`,
      };
    }
    return null;
  }, [videoMeta, scriptCheck]);

  // ------------------------------------------------------------ effects
  useEffect(() => {
    let alive = true;
    detectCapabilities().then((detected) => {
      if (alive) setCaps(detected);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      // Leaving the studio stops any running job and frees every object URL.
      jobIdRef.current += 1;
      sampleJobRef.current += 1;
      abortRef.current?.abort();
      releaseEngines();
      [videoUrlRef, sampleUrlRef, resultUrlRef].forEach((ref) => {
        if (ref.current) {
          URL.revokeObjectURL(ref.current);
          ref.current = null;
        }
      });
    };
  }, []);

  useEffect(() => {
    if (!sample.url) return;
    const audio = sampleAudioRef.current;
    if (!audio) return;
    audio.play().catch(() => {
      // Autoplay can be blocked. The visible audio controls still let the user press play.
    });
  }, [sample.url]);

  // ------------------------------------------------------------ cleanup helpers
  function clearSample(): void {
    sampleJobRef.current += 1;
    if (sampleAudioRef.current) sampleAudioRef.current.pause();
    if (sampleUrlRef.current) {
      URL.revokeObjectURL(sampleUrlRef.current);
      sampleUrlRef.current = null;
    }
    setSample(IDLE_SAMPLE);
  }

  function clearResult(): void {
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    setResult(null);
  }

  // ------------------------------------------------------------ video handlers
  function rejectVideo(message: string): void {
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
      videoUrlRef.current = null;
    }
    setVideoFile(null);
    setVideoUrl(null);
    setVideoMeta(null);
    setUploadError(message);
    clearResult();
    setJob(IDLE_JOB);
    setJobError(null);
    setCancelNotice(null);
  }

  function acceptVideoFile(file: File): void {
    if (controlsLocked) return;
    const check = validateVideoFile(file);
    if (!check.ok) {
      setUploadError(check.error);
      return;
    }
    if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    const url = URL.createObjectURL(file);
    videoUrlRef.current = url;
    setVideoFile(file);
    setVideoUrl(url);
    setVideoMeta(null);
    setUploadError(null);
    clearResult();
    setJob(IDLE_JOB);
    setJobError(null);
    setCancelNotice(null);
  }

  function handleVideoInput(event: React.ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) acceptVideoFile(file);
  }

  function handleRemoveVideo(): void {
    if (controlsLocked) return;
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
      videoUrlRef.current = null;
    }
    setVideoFile(null);
    setVideoUrl(null);
    setVideoMeta(null);
    setUploadError(null);
    clearResult();
    setJob(IDLE_JOB);
    setJobError(null);
    setCancelNotice(null);
  }

  function handlePreviewMetadata(event: React.SyntheticEvent<HTMLVideoElement>): void {
    const video = event.currentTarget;
    const problem = validateVideoDuration(video.duration);
    if (problem) {
      rejectVideo(problem);
      return;
    }
    setVideoMeta({ duration: video.duration, width: video.videoWidth, height: video.videoHeight });
    setUploadError(null);
  }

  function handlePreviewError(): void {
    rejectVideo(
      "This browser could not open this video. It may be damaged or use a codec it cannot read. Try an MP4 (H.264) or WebM file.",
    );
  }

  function handleDrop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    setIsDragging(false);
    if (controlsLocked) return;
    const file = event.dataTransfer.files?.[0];
    if (file) acceptVideoFile(file);
  }

  function handleDropzoneKey(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (!controlsLocked) videoInputRef.current?.click();
  }

  // ------------------------------------------------------------ script + option handlers
  function handleScriptChange(value: string): void {
    setScript(value);
    setScriptAttempted(false);
    setJobError(null);
    if (scriptFileMessage?.kind === "error") setScriptFileMessage(null);
  }

  async function handleScriptFileInput(event: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || controlsLocked) return;
    setScriptFileMessage(null);
    const result = await readScriptFile(file);
    if (!result.ok) {
      setScriptFileMessage({ kind: "error", text: result.error });
      return;
    }
    setScript(result.text);
    setScriptAttempted(false);
    setJobError(null);
    setScriptFileMessage({ kind: "ok", text: `Loaded ${file.name} (${formatBytes(file.size)}).` });
    window.requestAnimationFrame(() => scriptRef.current?.focus());
  }

  function handleUseDemo(): void {
    if (controlsLocked) return;
    setScript(DEMO_SCRIPT);
    setScriptAttempted(false);
    setJobError(null);
    setScriptFileMessage(null);
    window.requestAnimationFrame(() => scriptRef.current?.focus());
  }

  function handleSelectVoice(id: string): void {
    if (controlsLocked) return;
    setVoiceId(id);
    clearSample();
    setJobError(null);
  }

  function handleSpeedChange(value: number): void {
    setSpeed(value);
    clearSample();
  }

  function handlePitchChange(value: number): void {
    setPitch(value);
    clearSample();
  }

  function handleEngineChange(id: EngineId): void {
    if (id === "fast" && caps && !caps.webgpu) return;
    setEngine(id);
    setModelNotice(null);
    clearSample();
    setJobError(null);
  }

  // ------------------------------------------------------------ sample
  async function handlePlaySample(): Promise<void> {
    if (!caps?.wasm) {
      setSample({
        status: "error",
        percent: 0,
        message: "Voice samples need WebAssembly, and this browser does not have it turned on.",
        url: null,
      });
      return;
    }
    if (controlsLocked) return;

    const mySample = ++sampleJobRef.current;
    if (sampleAudioRef.current) sampleAudioRef.current.pause();
    if (sampleUrlRef.current) {
      URL.revokeObjectURL(sampleUrlRef.current);
      sampleUrlRef.current = null;
    }
    setSample({ status: "loading", percent: 0, message: "Preparing the voice engine…", url: null });

    const voice = getVoice(voiceId) ?? VOICES[0];
    const clampedPitch = clamp(pitch, -3, 3);

    try {
      const loaded = await loadTts(engine, {
        onDownload: (progress) => {
          if (sampleJobRef.current !== mySample) return;
          const percent = Math.round(progress.percent * 100);
          let message: string;
          if (progress.cached || progress.percent >= 1) message = "Engine ready. Generating the sample…";
          else if (progress.percent === 0) message = "Preparing the voice engine…";
          else message = `Downloading the ${progress.fileLabel.toLowerCase()} · ${percent}%`;
          setSample((previous) => ({ ...previous, status: "loading", percent, message }));
        },
        onFallback: () => {
          if (sampleJobRef.current !== mySample) return;
          setSample((previous) => ({
            ...previous,
            message: "Fast engine unavailable. Trying the Lite engine instead…",
          }));
        },
      });
      if (sampleJobRef.current !== mySample) return;

      if (loaded.usedFallback) {
        setEngine("lite");
        setModelNotice("Fast could not start on this device, so Cometflow switched to Lite for this session.");
      }

      setSample({ status: "generating", percent: 100, message: "Speaking the sample…", url: null });
      const speechOutcome = await generateSpeechWithFallback(
        loaded,
        {
          text: sampleLine(voice),
          voiceId: voice.id,
          speed,
          pitch: clampedPitch,
        },
        {
          onFallback: () => {
            if (sampleJobRef.current !== mySample) return;
            setSample({
              status: "loading",
              percent: 0,
              message: "The Fast engine could not speak here. Switching to the Lite engine…",
              url: null,
            });
          },
          onDownload: (progress) => {
            if (sampleJobRef.current !== mySample) return;
            const percent = Math.round(progress.percent * 100);
            let message: string;
            if (progress.cached || progress.percent >= 1) message = "Lite engine ready. Generating the sample…";
            else if (progress.percent === 0) message = "Preparing the Lite engine…";
            else message = `Downloading the Lite engine · ${percent}%`;
            setSample({ status: "loading", percent, message, url: null });
          },
          onStatus: (status) => {
            if (sampleJobRef.current !== mySample) return;
            setSample((previous) => ({ ...previous, message: `${status}…` }));
          },
        },
      );
      if (sampleJobRef.current !== mySample) return;

      if (speechOutcome.usedFallback) {
        setEngine("lite");
        setModelNotice("Fast could not generate speech here, so Cometflow switched to Lite for this session.");
      }

      const speech = speechOutcome.speech;
      const url = URL.createObjectURL(wavBlob(speech.samples, speech.sampleRate));
      sampleUrlRef.current = url;
      setSample({
        status: "ready",
        percent: 100,
        message: `Sample ready for ${voice.name} at ${speed.toFixed(2)}×.`,
        url,
      });
    } catch (error) {
      if (sampleJobRef.current !== mySample) return;
      setSample({
        status: "error",
        percent: 0,
        message: error instanceof Error ? error.message : "The sample could not be generated. Try again.",
        url: null,
      });
    }
  }

  // ------------------------------------------------------------ generate
  async function handleGenerate(): Promise<void> {
    if (!caps?.wasm || !caps?.canExportVideo || controlsLocked) return;

    setCancelNotice(null);
    setJobError(null);

    if (!videoFile || !videoUrl) {
      setJobError("Add a video first. Choose an MP4 or WebM file in step 01.");
      const target = document.getElementById("video-dropzone") ?? document.getElementById("video-source");
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.focus({ preventScroll: true });
      return;
    }
    if (!videoMeta) {
      setJobError("Wait for the video preview to finish loading, then press Generate dub again.");
      return;
    }

    setScriptAttempted(true);
    const check = validateScript(script, speed);
    if (!check.ok) {
      setJobError(check.error ?? "Add a script first.");
      scriptRef.current?.focus({ preventScroll: true });
      scriptRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const durationProblem = validateVideoDuration(videoMeta.duration);
    if (durationProblem) {
      setJobError(durationProblem);
      return;
    }

    const myJob = ++jobIdRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    const snapshot: Snapshot = {
      script: script.trim(),
      voiceId,
      speed,
      pitch: clamp(pitch, -3, 3),
      engine,
    };
    const voice = getVoice(voiceId) ?? VOICES[0];

    previewVideoRef.current?.pause();
    clearSample();
    clearResult();
    setJob({ stage: "model", percent: 0, title: "Preparing the voice engine", detail: "Starting the engine…" });

    let stage: JobStage = "model";
    const videoDuration = videoMeta.duration;

    try {
      const loaded = await loadTts(engine, {
        onDownload: (progress) => {
          if (jobIdRef.current !== myJob) return;
          const percent = Math.round(progress.percent * 100);
          if (progress.percent === 0) {
            setJob({ stage: "model", percent: 0, title: "Preparing the voice engine", detail: "Starting the engine…" });
            return;
          }
          if (progress.cached || progress.percent >= 1) {
            setJob({
              stage: "model",
              percent: 100,
              title: "Voice engine ready",
              detail: progress.cached
                ? "Loaded from this session or your browser cache."
                : "Model downloaded. Your browser will keep it for next time.",
            });
            return;
          }
          setJob({
            stage: "model",
            percent,
            title: "Downloading the voice model",
            detail: `${progress.fileLabel} · ${(progress.loadedBytes / 1_000_000).toFixed(0)} of ${(progress.totalBytes / 1_000_000).toFixed(0)} MB · ${percent}%. This download happens only once.`,
          });
        },
        onStatus: (status) => {
          if (jobIdRef.current !== myJob) return;
          setJob((previous) =>
            previous.stage === "model" && previous.percent === 0
              ? { ...previous, detail: `${status}…` }
              : previous,
          );
        },
        onFallback: () => {
          if (jobIdRef.current !== myJob) return;
          setJob({
            stage: "model",
            percent: 0,
            title: "Fast engine unavailable",
            detail: "Switching to the Lite engine. It downloads about 92 MB the first time.",
          });
        },
      });
      if (jobIdRef.current !== myJob || controller.signal.aborted) return;

      if (loaded.usedFallback) {
        setEngine("lite");
        setModelNotice("Fast could not start on this device, so Cometflow switched to Lite for this session.");
        snapshot.engine = "lite";
      }

      stage = "speech";
      setJob({
        stage: "speech",
        percent: 0,
        title: "Generating speech",
        detail: `Reading ${check.chunkCount} part${check.chunkCount === 1 ? "" : "s"} in ${voice.name}'s voice…`,
      });

      const speechOutcome = await generateSpeechWithFallback(
        loaded,
        {
          text: script,
          voiceId: voice.id,
          speed,
          pitch: snapshot.pitch,
          signal: controller.signal,
          onProgress: (progress) => {
            if (jobIdRef.current !== myJob) return;
            setJob({
              stage: "speech",
              percent: progress.percent,
              title: "Generating speech",
              detail: `Part ${progress.chunkIndex} of ${progress.chunkCount} · ${progress.percent}% · “${shorten(progress.text, 44)}”`,
            });
          },
        },
        {
          onFallback: () => {
            if (jobIdRef.current !== myJob) return;
            setJob({
              stage: "model",
              percent: 0,
              title: "Fast engine could not speak",
              detail: "Trying the Lite engine instead. It downloads about 92 MB the first time.",
            });
          },
          onDownload: (progress) => {
            if (jobIdRef.current !== myJob) return;
            const percent = Math.round(progress.percent * 100);
            if (progress.percent === 0) {
              setJob({ stage: "model", percent: 0, title: "Preparing the Lite engine", detail: "Starting the Lite engine…" });
            } else if (progress.cached || progress.percent >= 1) {
              setJob({
                stage: "speech",
                percent: 0,
                title: "Generating speech",
                detail: `Lite engine ready. Reading ${check.chunkCount} part${check.chunkCount === 1 ? "" : "s"} in ${voice.name}'s voice…`,
              });
            } else {
              setJob({
                stage: "model",
                percent,
                title: "Downloading the Lite engine",
                detail: `${progress.fileLabel} · ${(progress.loadedBytes / 1_000_000).toFixed(0)} of ${(progress.totalBytes / 1_000_000).toFixed(0)} MB · ${percent}%. Needed because Fast could not speak on this device.`,
              });
            }
          },
          onStatus: (status) => {
            if (jobIdRef.current !== myJob) return;
            setJob((previous) =>
              previous.stage === "model" && previous.percent === 0 ? { ...previous, detail: `${status}…` } : previous,
            );
          },
        },
      );
      if (jobIdRef.current !== myJob || controller.signal.aborted) return;

      if (speechOutcome.usedFallback) {
        setEngine("lite");
        snapshot.engine = "lite";
        setModelNotice("Fast could not generate speech here, so Cometflow switched to Lite for this session.");
      }

      const speech = speechOutcome.speech;
      stage = "export";
      setJob({
        stage: "export",
        percent: 0,
        title: "Recording the dubbed video",
        detail: `${formatClock(0)} / ${formatClock(videoDuration)} · Keep this tab in front while it records.`,
      });

      const exported = await exportDubbedVideo({
        videoUrl,
        audioSamples: speech.samples,
        sampleRate: speech.sampleRate,
        mimeType: caps.exportMimeType!,
        signal: controller.signal,
        onProgress: (progress) => {
          if (jobIdRef.current !== myJob) return;
          setJob({
            stage: "export",
            percent: progress.percent,
            title: "Recording the dubbed video",
            detail: `${formatClock(progress.currentTime)} / ${formatClock(progress.duration)} · ${progress.percent}% · Keep this tab in front.`,
          });
        },
      });
      if (jobIdRef.current !== myJob) return;

      const url = URL.createObjectURL(exported.blob);
      resultUrlRef.current = url;
      const fileName = downloadFileName(videoFile.name, voice.name, exported.extension);
      setResult({
        videoUrl: url,
        fileName,
        mimeType: exported.mimeType,
        extension: exported.extension,
        sizeBytes: exported.sizeBytes,
        videoDuration: exported.duration,
        speechDuration: speech.duration,
        width: exported.width,
        height: exported.height,
        snapshot: { ...snapshot },
      });
      setJob({
        stage: "done",
        percent: 100,
        title: "Your dub is ready",
        detail: `${formatLength(exported.duration)} video · ${formatBytes(exported.sizeBytes)} · ${exported.extension.toUpperCase()}`,
      });
    } catch (error) {
      if (jobIdRef.current !== myJob) return;
      if (isAbortError(error) || controller.signal.aborted) {
        setJob(IDLE_JOB);
        setCancelNotice(
          stage === "export" ? "Export cancelled. No video was saved." : "Generation cancelled. No video was saved.",
        );
        return;
      }
      setJob({ stage: "error", percent: 0, title: "The dub was not created", detail: "" });
      setJobError(error instanceof Error ? error.message : "Something went wrong while making the dub. Try again.");
    } finally {
      if (jobIdRef.current === myJob) abortRef.current = null;
    }
  }

  function handleCancel(): void {
    abortRef.current?.abort();
    setCancelNotice("Cancelling after the current step. This can take a few seconds…");
  }

  // ------------------------------------------------------------ labels
  let generateLabel = "Generate dub";
  if (sampleBusy) generateLabel = "Finishing sample…";
  else if (job.stage === "model") generateLabel = "Preparing voice engine…";
  else if (job.stage === "speech") generateLabel = "Generating speech…";
  else if (job.stage === "export") generateLabel = "Recording dubbed video…";
  else if (!caps) generateLabel = "Checking browser…";
  else if (!canRun) generateLabel = "Video export unavailable";

  let sampleLabel = "Play sample";
  if (sample.status === "loading") sampleLabel = `Loading engine ${sample.percent}%`;
  else if (sample.status === "generating") sampleLabel = "Making sample…";
  else if (sample.status === "ready") sampleLabel = "Play sample again";

  const generateDisabled = !caps || !canRun || controlsLocked;
  const sampleDisabled = !caps?.wasm || controlsLocked;
  const videoDurationLabel =
    videoMeta && Number.isFinite(videoMeta.duration)
      ? formatClock(videoMeta.duration)
      : videoMeta
        ? "Length unknown"
        : null;

  return (
    <div className="studio-page">
      <a className="skip-link" href="#studio-main">
        Skip to studio
      </a>

      <header className="site-header studio-header">
        <div className="container header-inner">
          <a className="brand" href="#/" aria-label="Cometflow home">
            <BrandMark />
            <BrandWordmark />
          </a>
          <div className="studio-header-right">
            <span className="local-pill">
              <LockIcon size={14} />
              Local session · nothing uploaded
            </span>
            <a className="btn btn-ghost btn-small" href="#/">
              Back to home
            </a>
          </div>
        </div>
      </header>

      <main id="studio-main" className="studio">
        <div className="studio-aura" aria-hidden="true" />
        <div className="container">
          <div className="studio-intro">
            <div>
              <p className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" />
                The dubbing desk
              </p>
              <h1>
                Turn your cut into <em>a new voice.</em>
              </h1>
            </div>
            <div>
              <p className="studio-lede">
                Add a video, paste the script, choose a voice. Cometflow builds the speech on this device and
                records it over your video. Nothing is uploaded, and there is no account to make.
              </p>
              <p className="studio-byline">
                By <strong>Pratyush Ranjan Roul</strong>
              </p>
            </div>
          </div>

          <div className="use-note" role="note">
            <InfoIcon size={18} />
            <p>
              <strong>Use responsibly.</strong> Every voice here is synthetic, not a real person. Use only
              videos and scripts you have the right to use, and do not use a dub to impersonate or mislead
              anyone. Your files never leave this device.
            </p>
          </div>

          {/* ------------------------------------------ capability messages */}
          {!caps && (
            <div className="engine-banner" role="status">
              <span className="spinner" aria-hidden="true" />
              <p>Checking what this browser can do…</p>
            </div>
          )}

          {caps && !caps.wasm && (
            <div className="alert alert-error" role="alert">
              <WarningIcon size={20} />
              <div>
                <strong>This browser cannot run the voice model.</strong>
                <p>
                  WebAssembly is turned off or not supported. Use a current version of Chrome, Edge, Firefox,
                  or Safari, then reload this page. Samples and dub generation stay off until then.
                </p>
              </div>
            </div>
          )}

          {caps && caps.wasm && !caps.canExportVideo && (
            <div className="alert alert-warning" role="alert">
              <WarningIcon size={20} />
              <div>
                <strong>Video export is not available in this browser.</strong>
                <p>
                  Cometflow needs MediaRecorder and canvas video capture to record the dub over your video.
                  You can still make a voice sample, but Generate dub stays off. Try a current version of
                  Chrome, Edge, Firefox, or Safari.
                </p>
              </div>
            </div>
          )}

          {caps && caps.wasm && caps.canExportVideo && (
            <div className="engine-banner" role="status">
              <InfoIcon size={17} />
              {caps.webgpu ? (
                <p>
                  WebGPU is available here, so the experimental <strong>Fast</strong> engine is enabled.{" "}
                  <strong>Lite</strong> stays selected by default: it is the tested path and downloads about 234 MB
                  less on the first run. If Fast fails to load or speak, Cometflow stops it and switches to Lite
                  in this session automatically.
                </p>
              ) : (
                <p>
                  WebGPU is not available in this browser. That is fine: the <strong>Lite</strong> engine
                  runs on WebAssembly and works here. The Fast engine stays off.
                </p>
              )}
            </div>
          )}

          <div className="studio-grid">
            {/* ================================================= LEFT COLUMN */}
            <div className="studio-col">
              {/* ------------------------------------------ video */}
              <section className="panel" id="video-source" aria-labelledby="source-title">
                <div className="panel-head">
                  <div>
                    <p className="panel-step">Step 01</p>
                    <h2 id="source-title">Add your video</h2>
                  </div>
                  {videoFile && (
                    <button
                      type="button"
                      className="text-button danger"
                      onClick={handleRemoveVideo}
                      disabled={controlsLocked}
                    >
                      <TrashIcon size={15} />
                      Remove
                    </button>
                  )}
                </div>

                {!videoFile ? (
                  <div
                    id="video-dropzone"
                    className={`dropzone${isDragging ? " is-dragging" : ""}${controlsLocked ? " is-disabled" : ""}`}
                    role="button"
                    tabIndex={0}
                    aria-label="Choose an MP4 or WebM video up to 1 GB and 10 minutes, or drop one here"
                    aria-disabled={controlsLocked}
                    onClick={() => {
                      if (!controlsLocked) videoInputRef.current?.click();
                    }}
                    onKeyDown={handleDropzoneKey}
                    onDragOver={(event) => {
                      event.preventDefault();
                      if (!controlsLocked) setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                  >
                    <span className="dropzone-icon">
                      <UploadIcon size={26} />
                    </span>
                    <strong>Drop your video here</strong>
                    <span>
                      or <u>choose a file</u> from your device
                    </span>
                    <small>
                      MP4 or WebM · up to 1 GB and {MAX_VIDEO_DURATION_SECONDS / 60} minutes · stays on this device
                    </small>
                  </div>
                ) : (
                  <>
                    <div className="video-preview-wrap">
                      {videoUrl && (
                        <video
                          key={videoUrl}
                          ref={previewVideoRef}
                          className="preview-video"
                          src={videoUrl}
                          controls
                          playsInline
                          preload="metadata"
                          onLoadedMetadata={handlePreviewMetadata}
                          onError={handlePreviewError}
                        />
                      )}
                    </div>

                    <div className="file-row">
                      <span className="file-icon">
                        <FilmIcon size={19} />
                      </span>
                      <div className="file-text">
                        <strong title={videoFile.name}>{videoFile.name}</strong>
                        <span>
                          {formatBytes(videoFile.size, 2)}
                          {videoDurationLabel ? ` · ${videoDurationLabel}` : ""}
                          {videoMeta && videoMeta.width > 0
                            ? ` · ${videoMeta.width}×${videoMeta.height}`
                            : " · Reading video…"}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-small"
                        onClick={() => videoInputRef.current?.click()}
                        disabled={controlsLocked}
                      >
                        Replace
                      </button>
                    </div>
                  </>
                )}

                <input
                  ref={videoInputRef}
                  className="sr-only"
                  type="file"
                  accept={VIDEO_ACCEPT}
                  onChange={handleVideoInput}
                  disabled={controlsLocked}
                  tabIndex={-1}
                  aria-label="Choose a video file"
                />

                {uploadError && (
                  <p className="field-error" role="alert">
                    {uploadError}
                  </p>
                )}

                {largeFile && videoFile && (
                  <div className="alert alert-warning compact" role="status">
                    <WarningIcon size={18} />
                    <div>
                      <strong>Large file ({formatBytes(videoFile.size, 0)}).</strong>
                      <p>
                        Export records in real time, so a 5-minute clip takes about 5 minutes to save. The hard
                        limit is 1 GB and 10 minutes. Keep this tab in front while it records.
                      </p>
                    </div>
                  </div>
                )}

                <p className="panel-footnote">
                  Your video is read straight from this device. Export records the picture in real time, at
                  up to 1920 pixels on the long edge.
                </p>
              </section>

              {/* ------------------------------------------ script */}
              <section className="panel" aria-labelledby="script-title">
                <div className="panel-head">
                  <div>
                    <p className="panel-step">Step 02</p>
                    <h2 id="script-title">Paste your script</h2>
                  </div>
                  <div className="panel-tools">
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => scriptFileInputRef.current?.click()}
                      disabled={controlsLocked}
                    >
                      <UploadIcon size={15} />
                      Load TXT
                    </button>
                    <button
                      type="button"
                      className="text-button"
                      onClick={handleUseDemo}
                      disabled={controlsLocked}
                    >
                      <SparkleIcon size={15} />
                      Use demo script
                    </button>
                  </div>
                </div>

                <input
                  ref={scriptFileInputRef}
                  className="sr-only"
                  type="file"
                  accept={SCRIPT_ACCEPT}
                  onChange={handleScriptFileInput}
                  disabled={controlsLocked}
                  tabIndex={-1}
                  aria-label="Choose a plain text script file"
                />

                <label className="sr-only" htmlFor="script">
                  Dub script
                </label>
                <textarea
                  id="script"
                  ref={scriptRef}
                  className={`script-area${showScriptError ? " has-error" : ""}`}
                  value={script}
                  onChange={(event) => handleScriptChange(event.target.value)}
                  placeholder="Paste or type the words you want spoken in your video…"
                  rows={9}
                  readOnly={controlsLocked}
                  spellCheck
                  aria-invalid={showScriptError}
                  aria-describedby="script-meta script-help"
                />

                {scriptFileMessage && (
                  <p
                    className={scriptFileMessage.kind === "error" ? "field-error" : "field-ok"}
                    role={scriptFileMessage.kind === "error" ? "alert" : "status"}
                  >
                    {scriptFileMessage.kind === "error" ? <WarningIcon size={16} /> : <CheckIcon size={16} />}
                    {scriptFileMessage.text}
                  </p>
                )}

                <div className="script-meta" id="script-meta">
                  <span className={overLimit ? "is-over" : ""}>
                    {scriptCheck.chars.toLocaleString("en-US")} / {MAX_SCRIPT_CHARS.toLocaleString("en-US")}{" "}
                    characters
                  </span>
                  <span>
                    {scriptCheck.words} word{scriptCheck.words === 1 ? "" : "s"} · about{" "}
                    {formatClock(scriptCheck.estimatedSeconds)} at {speed.toFixed(2)}×
                  </span>
                </div>

                {showScriptError && (
                  <p className="field-error" role="alert">
                    <WarningIcon size={16} />
                    {scriptCheck.error}
                  </p>
                )}

                {scriptCheck.warning && !showScriptError && (
                  <p className="field-warning" role="status">
                    <InfoIcon size={16} />
                    {scriptCheck.warning}
                  </p>
                )}

                <div className="info-box" id="script-help">
                  <InfoIcon size={18} />
                  <p>
                    <strong>Auto script is not included in v1.</strong> Browsers do not yet offer a reliable,
                    free, on-device way to transcribe a video&apos;s audio, so paste or type the words
                    yourself. That keeps this version dependable. Kokoro speaks English in this build.
                  </p>
                </div>
              </section>
            </div>

            {/* ================================================= RIGHT COLUMN */}
            <div className="studio-col">
              {/* ------------------------------------------ voice */}
              <section className="panel voice-panel" aria-labelledby="voice-title">
                <div className="panel-head">
                  <div>
                    <p className="panel-step">Step 03</p>
                    <h2 id="voice-title">Choose a voice</h2>
                  </div>
                  <span className="panel-badge">{VOICES.length} voices</span>
                </div>

                <VoicePicker selectedId={voiceId} onSelect={handleSelectVoice} disabled={controlsLocked} />

                <div className="sample-box">
                  <div className="selected-voice">
                    <span className="voice-avatar large" aria-hidden="true">
                      {selectedVoice.name.slice(0, 1)}
                    </span>
                    <div>
                      <span className="mono-label">Selected voice</span>
                      <strong>
                        {selectedVoice.name}{" "}
                        <small>
                          ({selectedVoice.accent.toUpperCase()}, {selectedVoice.gender})
                        </small>
                      </strong>
                      <span>
                        {accentLabel(selectedVoice.accent)} · Synthetic voice · {selectedVoice.style}
                      </span>
                    </div>
                  </div>

                  <div className="sample-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handlePlaySample}
                      disabled={sampleDisabled}
                    >
                      {sampleBusy ? <span className="spinner" aria-hidden="true" /> : <VolumeIcon size={18} />}
                      {sampleLabel}
                    </button>
                    <p className="sample-status" role="status" aria-live="polite">
                      {sample.status === "idle"
                        ? "Hear this voice with a short line before you commit."
                        : sample.message}
                    </p>
                    {(sample.status === "loading" || sample.status === "generating") && (
                      <div className="mini-progress" aria-hidden="true">
                        <span
                          className={sample.status === "generating" ? "is-indeterminate" : ""}
                          style={{ width: `${sample.status === "generating" ? 100 : sample.percent}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {sample.status === "error" && (
                    <p className="field-error" role="alert">
                      <WarningIcon size={16} />
                      {sample.message}
                    </p>
                  )}

                  {sample.url && (
                    <audio
                      ref={sampleAudioRef}
                      className="sample-audio"
                      controls
                      src={sample.url}
                      aria-label={`Sample of ${selectedVoice.name}`}
                    />
                  )}
                </div>
              </section>

              {/* ------------------------------------------ delivery, engine, generate */}
              <section className="panel controls-panel" aria-labelledby="controls-title">
                <div className="panel-head">
                  <div>
                    <p className="panel-step">Last step</p>
                    <h2 id="controls-title">Tune and generate</h2>
                  </div>
                </div>

                <fieldset className="control-set" disabled={controlsLocked}>
                  <legend>Delivery</legend>

                  <div className="slider-row">
                    <div className="slider-head">
                      <label htmlFor="speed">Speaking speed</label>
                      <output htmlFor="speed">{speed.toFixed(2)}×</output>
                    </div>
                    <input
                      id="speed"
                      type="range"
                      min={MIN_SPEED}
                      max={MAX_SPEED}
                      step={0.05}
                      value={speed}
                      onChange={(event) => handleSpeedChange(Number(event.target.value))}
                      aria-valuetext={`${speed.toFixed(2)} times`}
                    />
                    <div className="range-scale" aria-hidden="true">
                      <span>0.70× slower</span>
                      <span>1.40× faster</span>
                    </div>
                  </div>

                  <div className="slider-row">
                    <div className="slider-head">
                      <label htmlFor="pitch">Pitch</label>
                      <output htmlFor="pitch">{pitchLabel(pitch)}</output>
                    </div>
                    <input
                      id="pitch"
                      type="range"
                      min={-3}
                      max={3}
                      step={1}
                      value={pitch}
                      onChange={(event) => handlePitchChange(Number(event.target.value))}
                      aria-valuetext={pitchLabel(pitch)}
                      aria-describedby="pitch-hint"
                    />
                    <div className="range-scale" aria-hidden="true">
                      <span>Lower</span>
                      <span>Original</span>
                      <span>Higher</span>
                    </div>
                    <p className="field-hint" id="pitch-hint">
                      Kokoro has no pitch setting of its own. Cometflow shifts the pitch after synthesis and
                      adjusts the speaking speed to keep the timing you chose.
                    </p>
                  </div>
                </fieldset>

                <fieldset className="control-set" disabled={controlsLocked}>
                  <legend>Voice engine</legend>
                  <div className="engine-grid">
                    {(["lite", "fast"] as EngineId[]).map((id) => {
                      const info = ENGINES[id];
                      const needsGpu = id === "fast" && caps !== null && !caps.webgpu;
                      const active = engine === id;
                      return (
                        <label
                          key={id}
                          className={`engine-card${active ? " is-selected" : ""}${needsGpu ? " is-disabled" : ""}`}
                        >
                          <input
                            type="radio"
                            name="voice-engine"
                            value={id}
                            checked={active}
                            onChange={() => handleEngineChange(id)}
                            disabled={needsGpu}
                          />
                          <span className="engine-body">
                            <span className="engine-top">
                              <strong>{info.name}</strong>
                              <span className="engine-tag">
                                {id === "lite" ? "Recommended" : needsGpu ? "Needs WebGPU" : "WebGPU · experimental"}
                              </span>
                            </span>
                            <span className="engine-summary">{info.summary}</span>
                            <span className="engine-detail">
                              {needsGpu
                                ? "This browser does not offer WebGPU, so Fast is off here."
                                : info.detail}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                {modelNotice && (
                  <div className="alert alert-info compact" role="status">
                    <InfoIcon size={18} />
                    <p>{modelNotice}</p>
                  </div>
                )}

                <div className="estimate-row">
                  <div>
                    <span className="mono-label">Rough speech length</span>
                    <strong>
                      {scriptCheck.words > 0 ? `About ${formatClock(scriptCheck.estimatedSeconds)}` : "—"}
                    </strong>
                  </div>
                  <p>
                    {scriptCheck.words > 0
                      ? `${scriptCheck.words} word${scriptCheck.words === 1 ? "" : "s"} at ${speed.toFixed(2)}×, split into ${scriptCheck.chunkCount} part${scriptCheck.chunkCount === 1 ? "" : "s"}. Pauses are not counted.`
                      : "Add a script to see a rough speech length."}
                  </p>
                </div>

                {durationNote && (
                  <div
                    className={`alert compact ${durationNote.kind === "warn" ? "alert-warning" : "alert-info"}`}
                    role="status"
                  >
                    {durationNote.kind === "warn" ? <WarningIcon size={18} /> : <InfoIcon size={18} />}
                    <p>{durationNote.text}</p>
                  </div>
                )}

                <div className="generate-row">
                  <button
                    type="button"
                    className="btn btn-primary btn-large generate-btn"
                    onClick={handleGenerate}
                    disabled={generateDisabled}
                  >
                    {busy || sampleBusy ? (
                      <span className="spinner" aria-hidden="true" />
                    ) : (
                      <SparkleIcon size={19} />
                    )}
                    {generateLabel}
                  </button>
                  {(job.stage === "speech" || job.stage === "export") && (
                    <button type="button" className="btn btn-ghost" onClick={handleCancel}>
                      Cancel
                    </button>
                  )}
                </div>

                {jobError && (
                  <div className="alert alert-error" role="alert">
                    <WarningIcon size={20} />
                    <div>
                      <strong>The dub was not created.</strong>
                      <p>{jobError}</p>
                    </div>
                    <button
                      type="button"
                      className="alert-close"
                      aria-label="Dismiss error"
                      onClick={() => setJobError(null)}
                    >
                      <CloseIcon size={16} />
                    </button>
                  </div>
                )}

                {cancelNotice && (
                  <div className="alert alert-info compact" role="status">
                    <InfoIcon size={18} />
                    <p>{cancelNotice}</p>
                  </div>
                )}

                {job.stage !== "idle" && job.stage !== "error" && (
                  <div className="progress-panel" aria-live="polite">
                    <ol className="stage-steps" aria-label="Dub progress">
                      {STAGE_STEPS.map((step, index) => {
                        const current = STAGE_ORDER[job.stage];
                        const done = index < current || job.stage === "done";
                        const active = index === current && job.stage !== "done";
                        return (
                          <li
                            key={step.id}
                            className={`stage-step${done ? " is-done" : ""}${active ? " is-current" : ""}`}
                          >
                            <span className="stage-dot" aria-hidden="true">
                              {done ? <CheckIcon size={12} /> : index + 1}
                            </span>
                            {step.label}
                          </li>
                        );
                      })}
                    </ol>
                    <div className="progress-head">
                      <strong>{job.title}</strong>
                      <span>{job.percent}%</span>
                    </div>
                    <div
                      className="progress-track"
                      role="progressbar"
                      aria-label={job.title}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={job.percent}
                      aria-valuetext={`${job.title}, ${job.percent}%`}
                    >
                      <span style={{ width: `${clamp(job.percent, 0, 100)}%` }} />
                    </div>
                    <p className="progress-detail">{job.detail}</p>
                  </div>
                )}

                {result && (
                  <div className="result-panel">
                    <div className="result-head">
                      <div>
                        <span className="live-pill">
                          <i />
                          Dub ready
                        </span>
                        <h3>Your dubbed video</h3>
                      </div>
                      <span className="mono-label">{result.extension.toUpperCase()}</span>
                    </div>

                    <video
                      key={result.videoUrl}
                      className="result-video"
                      src={result.videoUrl}
                      controls
                      playsInline
                      preload="metadata"
                      aria-label="Dubbed video preview"
                    />

                    <ul className="result-meta" aria-label="Dubbed video details">
                      <li>{formatBytes(result.sizeBytes, 2)}</li>
                      <li>
                        {result.width}×{result.height}
                      </li>
                      <li>{formatLength(result.videoDuration)}</li>
                      <li>{describeMime(result.mimeType, result.extension)}</li>
                    </ul>

                    {stale && (
                      <div className="alert alert-warning compact" role="status">
                        <WarningIcon size={18} />
                        <p>
                          Settings changed since this dub was made. Generate again to update the video, or
                          download this version as it is.
                        </p>
                      </div>
                    )}

                    {result.speechDuration > result.videoDuration + 0.15 && (
                      <div className="alert alert-warning compact" role="status">
                        <WarningIcon size={18} />
                        <p>
                          The speech ran {formatLength(result.speechDuration)} and the video is{" "}
                          {formatLength(result.videoDuration)}. This dub is cut off at the end of the video.
                          Raise the speed or shorten the script for a full read.
                        </p>
                      </div>
                    )}

                    {result.speechDuration < result.videoDuration - 1 && (
                      <div className="alert alert-info compact" role="status">
                        <InfoIcon size={18} />
                        <p>
                          The speech ends at {formatClock(result.speechDuration)}; the rest of the{" "}
                          {formatClock(result.videoDuration)} video is silent.
                        </p>
                      </div>
                    )}

                    <div className="result-actions">
                      <a
                        className="btn btn-primary btn-large"
                        href={result.videoUrl}
                        download={result.fileName}
                      >
                        <DownloadIcon size={19} />
                        Download dubbed video
                      </a>
                      <p>
                        Saves as <strong>{result.fileName}</strong>. The original audio is replaced by the new
                        voice.
                      </p>
                    </div>
                  </div>
                )}
              </section>
            </div>
          </div>

          <p className="studio-footnote">
            Cometflow Dubbing Studio by X Studios Ops · Built by Pratyush Ranjan Roul. Voices by Kokoro-82M
            (Apache-2.0) and fully synthetic. Video export uses your browser&apos;s MediaRecorder. Nothing on
            this page is sent to a server.
          </p>
        </div>
      </main>
    </div>
  );
}
