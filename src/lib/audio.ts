/** Audio helpers shared by speech generation, playback and WAV export. */

export const DEFAULT_GAP_SECONDS = 0.14;
export const MAX_PITCH_SEMITONES = 3;
export const MIN_PITCH_SEMITONES = -3;

/** Join speech chunks with a short silence so sentences do not collide. */
export function concatWithSilence(
  chunks: Float32Array[],
  sampleRate: number,
  gapSeconds = DEFAULT_GAP_SECONDS,
): Float32Array {
  const usable = chunks.filter((chunk) => chunk.length > 0);
  if (usable.length === 0) return new Float32Array(0);
  if (usable.length === 1) return usable[0].slice();

  const gapSamples = Math.max(0, Math.round(gapSeconds * sampleRate));
  const totalLength = usable.reduce((sum, chunk) => sum + chunk.length, 0) + gapSamples * (usable.length - 1);
  const output = new Float32Array(totalLength);
  let offset = 0;
  usable.forEach((chunk, index) => {
    output.set(chunk, offset);
    offset += chunk.length;
    if (index < usable.length - 1) offset += gapSamples;
  });
  return output;
}

/**
 * Change pitch by resampling. A higher pitch makes the clip shorter here;
 * callers compensate the speaking speed before synthesis so the final length
 * stays at the requested speed.
 */
export function applyPitch(samples: Float32Array, semitones: number): Float32Array {
  if (!Number.isFinite(semitones) || Math.abs(semitones) < 0.01) return samples.slice();
  const clamped = Math.min(MAX_PITCH_SEMITONES, Math.max(MIN_PITCH_SEMITONES, semitones));
  const ratio = 2 ** (clamped / 12);
  const outLength = Math.max(1, Math.floor(samples.length / ratio));
  const output = new Float32Array(outLength);
  for (let i = 0; i < outLength; i += 1) {
    const position = i * ratio;
    const left = Math.floor(position);
    const right = Math.min(samples.length - 1, left + 1);
    const fraction = position - left;
    output[i] = samples[left] * (1 - fraction) + samples[right] * fraction;
  }
  return output;
}

/** Speed passed to Kokoro so that pitch shifting still lands on the requested rate. */
export function speedForPitch(speed: number, semitones: number): number {
  const clamped = Math.min(MAX_PITCH_SEMITONES, Math.max(MIN_PITCH_SEMITONES, semitones));
  const ratio = 2 ** (clamped / 12);
  return Math.min(2, Math.max(0.5, speed / ratio));
}

/** Clamp samples to [-1, 1] and turn NaN/Infinity into silence. */
export function sanitizeSamples(samples: Float32Array): Float32Array {
  const output = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const value = samples[i];
    output[i] = Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
  }
  return output;
}

export function peakAmplitude(samples: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const value = Math.abs(samples[i]);
    if (Number.isFinite(value) && value > peak) peak = value;
  }
  return peak;
}

export function hasAudibleSpeech(samples: Float32Array): boolean {
  return samples.length > 0 && peakAmplitude(samples) > 0.001;
}

/**
 * Encode mono float samples as a 16-bit PCM WAV file.
 * Returns the complete file as an ArrayBuffer.
 */
export function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const bytesPerSample = 2;
  const dataLength = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  const writeString = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataLength, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // format = PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true); // bits per sample
  writeString(36, "data");
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const raw = samples[i];
    const value = Number.isFinite(raw) ? Math.max(-1, Math.min(1, raw)) : 0;
    view.setInt16(offset, value < 0 ? Math.round(value * 0x8000) : Math.round(value * 0x7fff), true);
    offset += 2;
  }
  return buffer;
}

export function wavBlob(samples: Float32Array, sampleRate: number): Blob {
  return new Blob([encodeWav(samples, sampleRate)], { type: "audio/wav" });
}

/**
 * A crude stand-in for an audio level meter, used only for the landing page art.
 * Returns deterministic bar heights for a given count.
 */
export function decorativeWaveHeights(count: number): number[] {
  return Array.from({ length: count }, (_, index) => {
    const a = Math.sin(index * 0.73 + 0.4) * 0.5 + 0.5;
    const b = Math.sin(index * 0.21 + 1.3) * 0.5 + 0.5;
    const fade = 0.55 + 0.45 * Math.sin((index / Math.max(1, count - 1)) * Math.PI);
    return Math.round((0.22 + 0.66 * (a * 0.6 + b * 0.4)) * fade * 100) / 100;
  });
}
