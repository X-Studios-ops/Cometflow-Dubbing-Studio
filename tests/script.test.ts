import { describe, expect, it } from "vitest";
import {
  MAX_SCRIPT_CHARS,
  countWords,
  estimateSpeechSeconds,
  splitScript,
  splitSentences,
  validateScript,
} from "../src/lib/script";

describe("splitSentences", () => {
  it("keeps normal sentences together with their punctuation", () => {
    expect(splitSentences("Hello world. This is a test! Is it working? Yes.")).toEqual([
      "Hello world.",
      "This is a test!",
      "Is it working?",
      "Yes.",
    ]);
  });

  it("does not split decimals, dotted acronyms or titles", () => {
    expect(splitSentences("Dr. Rao scored 3.5 points. Then he left!")).toEqual([
      "Dr. Rao scored 3.5 points.",
      "Then he left!",
    ]);
    expect(splitSentences("The U.S. team won. Next up: France.")).toHaveLength(2);
    expect(splitSentences("J. K. Rowling wrote it. Fans loved it.")).toHaveLength(2);
  });

  it("keeps closing quotes with the sentence", () => {
    expect(splitSentences('"Are you ready?" she asked. Yes!')).toEqual(['"Are you ready?"', "she asked.", "Yes!"]);
  });

  it("returns an empty list for blank text", () => {
    expect(splitSentences("   ")).toEqual([]);
  });
});

describe("splitScript", () => {
  it("splits sentences and lines into chunks", () => {
    expect(splitScript("Hello world. This is a test.\nSecond line here.")).toEqual([
      "Hello world.",
      "This is a test.",
      "Second line here.",
    ]);
  });

  it("drops punctuation-only chunks", () => {
    expect(splitScript("... !!! \n Hello there.")).toEqual(["Hello there."]);
  });

  it("never exceeds the character limit and loses no words", () => {
    const words = Array.from({ length: 70 }, (_, index) => `word${index}`);
    const raw = `${words.join(" ")}.`;
    const chunks = splitScript(raw, 120);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(120);
    expect(chunks.join(" ")).toBe(raw);
  });

  it("prefers clause boundaries for long sentences", () => {
    const raw =
      "When the comet passed over the quiet town, every window lit up at once, and nobody could look away.";
    const chunks = splitScript(raw, 58);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(58);
    expect(chunks.join(" ")).toBe(raw);
  });

  it("hard-splits a single very long token", () => {
    const raw = "a".repeat(150);
    const chunks = splitScript(raw, 60);
    expect(chunks.every((chunk) => chunk.length <= 60)).toBe(true);
    expect(chunks.join("")).toBe(raw);
  });

  it("returns nothing for empty input", () => {
    expect(splitScript("")).toEqual([]);
    expect(splitScript("   \n\n  ")).toEqual([]);
  });
});

describe("validateScript", () => {
  it("rejects an empty script", () => {
    const check = validateScript("");
    expect(check.ok).toBe(false);
    expect(check.error).toBe("Paste or type a script first.");
    expect(check.words).toBe(0);
  });

  it("rejects punctuation without words", () => {
    const check = validateScript("... !!!");
    expect(check.ok).toBe(false);
    expect(check.error).toContain("no speakable words");
  });

  it("accepts a normal script and reports useful numbers", () => {
    const check = validateScript("Hello world. This is a test.");
    expect(check.ok).toBe(true);
    expect(check.error).toBeNull();
    expect(check.warning).toBeNull();
    expect(check.words).toBe(6);
    expect(check.chunkCount).toBe(2);
    expect(check.chars).toBe(28);
    expect(check.estimatedSeconds).toBeGreaterThan(0);
  });

  it("rejects scripts above the character limit and explains the overflow", () => {
    const check = validateScript("a".repeat(MAX_SCRIPT_CHARS + 1));
    expect(check.ok).toBe(false);
    expect(check.error).toContain("2,501 characters");
    expect(check.error).toContain("Remove 1 character to continue.");
  });

  it("rejects a script with far too many one-word lines", () => {
    const check = validateScript(Array.from({ length: 81 }, (_, index) => `Word${index}`).join("\n"));
    expect(check.ok).toBe(false);
    expect(check.error).toContain("too many short lines");
  });

  it("warns when the script has no Latin letters", () => {
    const check = validateScript("こんにちは世界");
    expect(check.ok).toBe(true);
    expect(check.warning).toContain("speaks English");
  });

  it("uses the chosen speed for its time estimate", () => {
    const slow = validateScript("One two three four five six.", 0.8);
    const fast = validateScript("One two three four five six.", 1.3);
    expect(fast.estimatedSeconds).toBeLessThan(slow.estimatedSeconds);
  });
});

describe("countWords and estimateSpeechSeconds", () => {
  it("counts only tokens with letters or numbers", () => {
    expect(countWords("  one — two ... three  ")).toBe(3);
    expect(countWords("")).toBe(0);
  });

  it("estimates 155 words per minute at 1x", () => {
    expect(estimateSpeechSeconds(155, 1)).toBeCloseTo(60, 5);
    expect(estimateSpeechSeconds(0, 1)).toBe(0);
    expect(estimateSpeechSeconds(155, 2)).toBeCloseTo(estimateSpeechSeconds(155, 1.4), 5);
  });
});
