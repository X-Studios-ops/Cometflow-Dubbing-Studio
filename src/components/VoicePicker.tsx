import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  VOICES,
  VOICE_FILTER_DEFS,
  filterVoices,
  genderLabel,
  voiceFilterCount,
  voiceLabel,
  type VoiceFilterId,
} from "../data/voices";
import { CheckIcon, SearchIcon } from "./Icons";

interface VoicePickerProps {
  selectedId: string;
  onSelect: (voiceId: string) => void;
  disabled?: boolean;
}

export function VoicePicker({ selectedId, onSelect, disabled = false }: VoicePickerProps) {
  const [filter, setFilter] = useState<VoiceFilterId>("all");
  const [query, setQuery] = useState("");
  const gridRef = useRef<HTMLDivElement>(null);
  const visible = useMemo(() => filterVoices(filter, query), [filter, query]);

  // A new filter or search starts at the top of the list, not wherever the
  // previous list happened to be scrolled to.
  useEffect(() => {
    gridRef.current?.scrollTo({ top: 0 });
  }, [filter, query]);

  return (
    <div className="voice-picker">
      <div className="voice-tools">
        <div className="filter-row" role="group" aria-label="Filter voices by accent and gender">
          {VOICE_FILTER_DEFS.map((definition) => {
            const active = filter === definition.id;
            return (
              <button
                key={definition.id}
                type="button"
                className={`filter-chip${active ? " is-active" : ""}`}
                aria-pressed={active}
                onClick={() => setFilter(definition.id)}
                disabled={disabled}
              >
                {definition.label}
                <span>{voiceFilterCount(definition.id)}</span>
              </button>
            );
          })}
        </div>
        <label className="search-field">
          <span className="sr-only">Search voices by name or style</span>
          <SearchIcon size={17} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name or style"
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
          />
        </label>
      </div>

      <div className="voice-grid" ref={gridRef} role="radiogroup" aria-label="Choose a voice">
        {visible.map((voice, index) => {
          const selected = voice.id === selectedId;
          return (
            <label
              key={voice.id}
              className={`voice-option${selected ? " is-selected" : ""}${disabled ? " is-disabled" : ""}`}
              style={{ "--i": Math.min(index, 10) } as CSSProperties}
            >
              <input
                type="radio"
                name="cometflow-voice"
                value={voice.id}
                checked={selected}
                onChange={() => onSelect(voice.id)}
                disabled={disabled}
                aria-label={voiceLabel(voice)}
              />
              <span className="voice-option-body">
                <span className="voice-option-top">
                  <strong>{voice.name}</strong>
                  <span className="voice-grade" title={`Overall quality grade from the Kokoro team: ${voice.grade}`}>
                    {voice.grade}
                  </span>
                </span>
                <span className="voice-option-meta">
                  {voice.accent.toUpperCase()} · {genderLabel(voice.gender)}
                </span>
                <span className="voice-option-style">{voice.style}</span>
              </span>
              <span className="voice-check" aria-hidden="true">
                <CheckIcon size={13} />
              </span>
            </label>
          );
        })}
        {visible.length === 0 && (
          <div className="voice-empty">
            <p>No voices match “{query}”.</p>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
            >
              Clear search and show all {VOICES.length} voices
            </button>
          </div>
        )}
      </div>

      <p className="voice-count" role="status" aria-live="polite">
        Showing {visible.length} of {VOICES.length} voices. The letter badge is the Kokoro team&apos;s quality
        grade.
      </p>
    </div>
  );
}
