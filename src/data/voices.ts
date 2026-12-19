export type VoiceAccent = "us" | "uk";
export type VoiceGender = "female" | "male";
export type VoiceFilterId = "all" | "us-female" | "us-male" | "uk-female" | "uk-male";

export interface Voice {
  id: string;
  name: string;
  accent: VoiceAccent;
  gender: VoiceGender;
  /** Short, friendly description of the character of the voice. */
  style: string;
  /** Overall quality grade published by the Kokoro team. */
  grade: string;
}

/**
 * The 28 English voices built into Kokoro-82M v1.0.
 * These match the voice IDs shipped in kokoro-js 1.2.1.
 */
export const VOICES: Voice[] = [
  // American English, female
  { id: "af_heart", name: "Heart", accent: "us", gender: "female", style: "Warm · Signature", grade: "A" },
  { id: "af_bella", name: "Bella", accent: "us", gender: "female", style: "Bright · Expressive", grade: "A-" },
  { id: "af_nicole", name: "Nicole", accent: "us", gender: "female", style: "Soft · Intimate", grade: "B-" },
  { id: "af_sarah", name: "Sarah", accent: "us", gender: "female", style: "Clear · Friendly", grade: "C+" },
  { id: "af_aoede", name: "Aoede", accent: "us", gender: "female", style: "Smooth · Storyteller", grade: "C+" },
  { id: "af_kore", name: "Kore", accent: "us", gender: "female", style: "Calm · Confident", grade: "C+" },
  { id: "af_alloy", name: "Alloy", accent: "us", gender: "female", style: "Neutral · Crisp", grade: "C" },
  { id: "af_nova", name: "Nova", accent: "us", gender: "female", style: "Fresh · Modern", grade: "C" },
  { id: "af_sky", name: "Sky", accent: "us", gender: "female", style: "Light · Airy", grade: "C-" },
  { id: "af_jessica", name: "Jessica", accent: "us", gender: "female", style: "Direct · Casual", grade: "D" },
  { id: "af_river", name: "River", accent: "us", gender: "female", style: "Mellow · Relaxed", grade: "D" },
  // American English, male
  { id: "am_fenrir", name: "Fenrir", accent: "us", gender: "male", style: "Deep · Cinematic", grade: "C+" },
  { id: "am_michael", name: "Michael", accent: "us", gender: "male", style: "Steady · Trustworthy", grade: "C+" },
  { id: "am_puck", name: "Puck", accent: "us", gender: "male", style: "Playful · Upbeat", grade: "C+" },
  { id: "am_echo", name: "Echo", accent: "us", gender: "male", style: "Smooth · Low-key", grade: "D" },
  { id: "am_eric", name: "Eric", accent: "us", gender: "male", style: "Even · Matter-of-fact", grade: "D" },
  { id: "am_liam", name: "Liam", accent: "us", gender: "male", style: "Easygoing · Conversational", grade: "D" },
  { id: "am_onyx", name: "Onyx", accent: "us", gender: "male", style: "Rich · Authoritative", grade: "D" },
  { id: "am_adam", name: "Adam", accent: "us", gender: "male", style: "Gritty · Bold", grade: "F+" },
  { id: "am_santa", name: "Santa", accent: "us", gender: "male", style: "Jolly · Older", grade: "D-" },
  // British English, female
  { id: "bf_emma", name: "Emma", accent: "uk", gender: "female", style: "Polished · Warm", grade: "B-" },
  { id: "bf_isabella", name: "Isabella", accent: "uk", gender: "female", style: "Elegant · Clear", grade: "C" },
  { id: "bf_alice", name: "Alice", accent: "uk", gender: "female", style: "Crisp · Bright", grade: "D" },
  { id: "bf_lily", name: "Lily", accent: "uk", gender: "female", style: "Gentle · Soft-spoken", grade: "D" },
  // British English, male
  { id: "bm_fable", name: "Fable", accent: "uk", gender: "male", style: "Storybook · Expressive", grade: "C" },
  { id: "bm_george", name: "George", accent: "uk", gender: "male", style: "Classic · Refined", grade: "C" },
  { id: "bm_lewis", name: "Lewis", accent: "uk", gender: "male", style: "Warm · Grounded", grade: "D+" },
  { id: "bm_daniel", name: "Daniel", accent: "uk", gender: "male", style: "Newsreader · Clear", grade: "D" },
];

export const DEFAULT_VOICE_ID = "af_heart";

export function accentLabel(accent: VoiceAccent): string {
  return accent === "us" ? "English (US)" : "English (UK)";
}

export function genderLabel(gender: VoiceGender): string {
  return gender === "female" ? "Female" : "Male";
}

export function getVoice(id: string): Voice | undefined {
  return VOICES.find((voice) => voice.id === id);
}

/** Generic, descriptive label for a voice. Never a real person or brand. */
export function voiceLabel(voice: Voice): string {
  return `${voice.name} (${voice.accent.toUpperCase()}, ${voice.gender})`;
}

export function filterVoices(filter: VoiceFilterId, query: string): Voice[] {
  const needle = query.trim().toLowerCase();
  return VOICES.filter((voice) => {
    if (filter !== "all") {
      const [accent, gender] = filter.split("-");
      if (voice.accent !== accent || voice.gender !== gender) return false;
    }
    if (!needle) return true;
    return (
      voice.name.toLowerCase().includes(needle) ||
      voice.style.toLowerCase().includes(needle) ||
      accentLabel(voice.accent).toLowerCase().includes(needle) ||
      genderLabel(voice.gender).toLowerCase().includes(needle)
    );
  });
}

export interface VoiceGroup {
  accent: VoiceAccent;
  gender: VoiceGender;
  label: string;
  voices: Voice[];
}

export function voiceGroups(): VoiceGroup[] {
  const groups: VoiceGroup[] = [
    { accent: "us", gender: "female", label: "American · Female", voices: [] },
    { accent: "us", gender: "male", label: "American · Male", voices: [] },
    { accent: "uk", gender: "female", label: "British · Female", voices: [] },
    { accent: "uk", gender: "male", label: "British · Male", voices: [] },
  ];
  for (const voice of VOICES) {
    groups.find((group) => group.accent === voice.accent && group.gender === voice.gender)?.voices.push(voice);
  }
  return groups;
}

export function sampleLine(voice: Voice): string {
  return `Hi, I'm ${voice.name}. This is how your video could sound.`;
}

export const DEMO_SCRIPT = `Some stories don't need a bigger budget. They need a voice.

This is a demo script for Cometflow. Paste your own words here, choose one of the voices, and hear them speak over your video. Everything runs on this device, so your footage stays private. When the dub is ready, download the finished video and share it with the world.`;

/** Voice filter tabs, in display order. */
export const VOICE_FILTER_DEFS: { id: VoiceFilterId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "us-female", label: "US female" },
  { id: "us-male", label: "US male" },
  { id: "uk-female", label: "UK female" },
  { id: "uk-male", label: "UK male" },
];

export function voiceFilterCount(filter: VoiceFilterId): number {
  if (filter === "all") return VOICES.length;
  const [accent, gender] = filter.split("-");
  return VOICES.filter((voice) => voice.accent === accent && voice.gender === gender).length;
}
