import { describe, expect, it } from "vitest";
import {
  DEFAULT_VOICE_ID,
  VOICES,
  VOICE_FILTER_DEFS,
  accentLabel,
  filterVoices,
  genderLabel,
  getVoice,
  sampleLine,
  voiceFilterCount,
  voiceGroups,
  voiceLabel,
} from "../src/data/voices";

describe("voice catalogue", () => {
  it("contains 28 voices with unique IDs", () => {
    expect(VOICES).toHaveLength(28);
    expect(new Set(VOICES.map((voice) => voice.id)).size).toBe(28);
  });

  it("matches the Kokoro group counts", () => {
    expect(voiceFilterCount("all")).toBe(28);
    expect(voiceFilterCount("us-female")).toBe(11);
    expect(voiceFilterCount("us-male")).toBe(9);
    expect(voiceFilterCount("uk-female")).toBe(4);
    expect(voiceFilterCount("uk-male")).toBe(4);
    expect(VOICE_FILTER_DEFS.map((definition) => definition.id)).toEqual([
      "all",
      "us-female",
      "us-male",
      "uk-female",
      "uk-male",
    ]);
  });

  it("keeps the default voice available", () => {
    expect(getVoice(DEFAULT_VOICE_ID)?.name).toBe("Heart");
    expect(getVoice("missing")).toBeUndefined();
  });

  it("every voice has a name, style and grade", () => {
    for (const voice of VOICES) {
      expect(voice.name.length).toBeGreaterThan(1);
      expect(voice.style.length).toBeGreaterThan(2);
      expect(voice.grade.length).toBeGreaterThan(0);
      expect(voice.id.startsWith(voice.accent === "us" ? "a" : "b")).toBe(true);
      expect(sampleLine(voice)).toContain(voice.name);
    }
  });

  it("filters by group and search text", () => {
    expect(filterVoices("all", "")).toHaveLength(28);
    expect(filterVoices("us-female", "").every((voice) => voice.id.startsWith("af_"))).toBe(true);
    expect(filterVoices("uk-male", "")).toHaveLength(4);
    expect(filterVoices("all", "heart").map((voice) => voice.id)).toEqual(["af_heart"]);
    expect(filterVoices("all", "cinematic").map((voice) => voice.id)).toEqual(["am_fenrir"]);
    expect(filterVoices("all", "English (UK)")).toHaveLength(8);
    expect(filterVoices("uk-female", "heart")).toHaveLength(0);
    expect(filterVoices("all", "  HEART  ")).toHaveLength(1);
  });

  it("groups every voice exactly once", () => {
    const groups = voiceGroups();
    expect(groups).toHaveLength(4);
    expect(groups.reduce((sum, group) => sum + group.voices.length, 0)).toBe(28);
    expect(groups.map((group) => group.voices.length)).toEqual([11, 9, 4, 4]);
  });

  it("uses clear labels", () => {
    expect(accentLabel("us")).toBe("English (US)");
    expect(accentLabel("uk")).toBe("English (UK)");
    expect(genderLabel("female")).toBe("Female");
    expect(genderLabel("male")).toBe("Male");
  });

  it("uses generic, descriptive voice labels", () => {
    const bella = VOICES.find((voice) => voice.id === "af_bella")!;
    expect(voiceLabel(bella)).toBe("Bella (US, female)");
    expect(voiceLabel(getVoice("bm_george")!)).toBe("George (UK, male)");
    for (const voice of VOICES) {
      expect(voiceLabel(voice)).toMatch(/^[A-Za-z]+ \((US|UK), (female|male)\)$/);
    }
  });
});
