export const MAX_SCRIPT_CHARS = 2500;
export const MAX_CHUNK_CHARS = 220;
export const WORDS_PER_MINUTE = 155;
export const MAX_SPEED = 1.4;
export const MIN_SPEED = 0.7;

export interface ScriptCheck {
  ok: boolean;
  error: string | null;
  warning: string | null;
  chars: number;
  words: number;
  chunkCount: number;
  /** Estimated speech length in seconds at the given speed, punctuation pauses excluded. */
  estimatedSeconds: number;
}

const ABBREVIATIONS = new Set([
  "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "mt", "vs", "etc", "no", "fig", "dept", "est",
  "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
]);

function hasSpeakable(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text);
}

export function countWords(text: string): number {
  const tokens = text.trim().split(/\s+/);
  return tokens.filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

/** Rough speech length in seconds. Real output varies with punctuation and the voice. */
export function estimateSpeechSeconds(words: number, speed = 1): number {
  if (words <= 0) return 0;
  const safeSpeed = Math.min(MAX_SPEED, Math.max(MIN_SPEED, speed));
  return (words / WORDS_PER_MINUTE) * 60 / safeSpeed;
}

/** Split a block of text into sentence-like units, keeping punctuation. */
export function splitSentences(block: string): string[] {
  const text = block.replace(/\s+/g, " ").trim();
  if (!text) return [];
  const units: string[] = [];
  let start = 0;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char !== "." && char !== "!" && char !== "?" && char !== "…") continue;

    // Consume runs such as "?!" or "..." and any closing quote or bracket.
    let after = i + 1;
    while (after < text.length && /[.!?…]/.test(text[after])) after += 1;
    // A mark inside a token (3.5, example.com, U.S.A) is not a sentence end.
    if (after < text.length && !/[\s"'”’)\]]/.test(text[after])) {
      i = after - 1;
      continue;
    }
    while (after < text.length && /["'”’)\]]/.test(text[after])) after += 1;

    const next = text.slice(after).trimStart();
    if (char === "." && next.length > 0) {
      const before = text.slice(start, i + 1);
      const wordMatch = before.match(/([A-Za-z][A-Za-z.]*)\.$/);
      if (wordMatch) {
        const raw = wordMatch[1];
        const lower = raw.toLowerCase().replace(/\./g, "");
        // Common titles and abbreviations: "Dr. Rao", "etc. and more".
        if (ABBREVIATIONS.has(lower)) {
          i = after - 1;
          continue;
        }
        // Dotted acronyms such as "U.S." or "e.g.".
        if (/^(?:[A-Za-z]\.)+[A-Za-z]$/.test(raw)) {
          i = after - 1;
          continue;
        }
        // Initials before a name: "J. K. Rowling".
        if (/^[A-Z]$/.test(raw) && /^[A-Z]/.test(next)) {
          i = after - 1;
          continue;
        }
        // A lone lowercase letter after a dot is almost always an initial or domain part.
        if (/^[a-z]$/.test(raw) && /^[a-z0-9]/.test(next)) {
          i = after - 1;
          continue;
        }
      }
    }

    const fragment = text.slice(start, after).trim();
    if (fragment) units.push(fragment);
    start = after;
    i = after - 1;
  }

  const tail = text.slice(start).trim();
  if (tail) units.push(tail);
  return units;
}

function splitByWords(text: string, maxChars: number): string[] {
  const pieces: string[] = [];
  let current = "";
  const pushCurrent = () => {
    if (current.trim()) pieces.push(current.trim());
    current = "";
  };

  for (const rawWord of text.split(/\s+/).filter(Boolean)) {
    let word = rawWord;
    // A single "word" can be longer than the limit (for example a URL).
    while (word.length > maxChars) {
      pushCurrent();
      pieces.push(word.slice(0, maxChars));
      word = word.slice(maxChars);
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxChars) {
      pushCurrent();
      current = word;
    } else {
      current = candidate;
    }
  }
  pushCurrent();
  return pieces;
}

function splitLongUnit(unit: string, maxChars: number): string[] {
  if (unit.length <= maxChars) return [unit];
  // Prefer clause boundaries, then commas, then spaces.
  const clauses = unit.replace(/([,;:—–])\s+/g, "$1\u0001").split("\u0001").filter(Boolean);
  const pieces: string[] = [];
  let current = "";

  for (const clause of clauses) {
    if (clause.length > maxChars) {
      if (current) {
        pieces.push(current);
        current = "";
      }
      pieces.push(...splitByWords(clause, maxChars));
      continue;
    }
    const candidate = current ? `${current} ${clause}` : clause;
    if (candidate.length > maxChars) {
      if (current) pieces.push(current);
      current = clause;
    } else {
      current = candidate;
    }
  }
  if (current) pieces.push(current);
  return pieces;
}

/**
 * Break a script into speakable chunks. Each chunk stays below maxChars so no
 * part of the text is lost to the model's token limit and progress is visible.
 */
export function splitScript(raw: string, maxChars = MAX_CHUNK_CHARS): string[] {
  const safeMax = Math.max(40, Math.floor(maxChars));
  const blocks = raw.replace(/\r/g, "").split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const chunks: string[] = [];

  for (const block of blocks) {
    for (const unit of splitSentences(block)) {
      if (!hasSpeakable(unit)) continue;
      for (const piece of splitLongUnit(unit, safeMax)) {
        const cleaned = piece.replace(/\s+/g, " ").trim();
        if (hasSpeakable(cleaned)) chunks.push(cleaned);
      }
    }
  }
  return chunks;
}

export function validateScript(raw: string, speed = 1): ScriptCheck {
  const normalized = raw.replace(/\r\n/g, "\n").trim();
  const chars = Array.from(normalized).length;
  const words = countWords(normalized);
  const chunks = normalized ? splitScript(normalized) : [];
  const base = {
    ok: false,
    error: null as string | null,
    warning: null as string | null,
    chars,
    words,
    chunkCount: chunks.length,
    estimatedSeconds: estimateSpeechSeconds(words, speed),
  };

  if (!normalized) {
    return { ...base, error: "Paste or type a script first." };
  }
  if (chars > MAX_SCRIPT_CHARS) {
    const extra = chars - MAX_SCRIPT_CHARS;
    return {
      ...base,
      error: `This script is ${chars.toLocaleString("en-US")} characters. The limit is ${MAX_SCRIPT_CHARS.toLocaleString("en-US")} characters. Remove ${extra.toLocaleString("en-US")} ${extra === 1 ? "character" : "characters"} to continue.`,
    };
  }
  if (!hasSpeakable(normalized)) {
    return { ...base, error: "The script has no speakable words yet. Add a sentence and try again." };
  }
  if (chunks.length === 0) {
    return { ...base, error: "The script has no speakable words yet. Add a sentence and try again." };
  }
  if (chunks.length > 80) {
    return {
      ...base,
      error: "This script has too many short lines for one dub. Join some lines together so the model can read it smoothly.",
    };
  }
  const warning = /[A-Za-z]/.test(normalized)
    ? null
    : "This voice model speaks English. Text without Latin letters may sound wrong.";
  return { ...base, ok: true, warning };
}
