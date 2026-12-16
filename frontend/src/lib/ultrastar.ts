import { LyricLine, LyricWord, MelodyNote, Song } from "./types";

function extractYtIdFromTag(val: string): string | null {
  const trimmed = val.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const vMatch = trimmed.match(/(?:v=|youtu\.be\/|embed\/)([a-zA-Z0-9_-]{11})/);
  return vMatch ? vMatch[1] : null;
}

/**
 * Parses standard UltraStar .txt format (#TITLE, #ARTIST, #BPM, #GAP, #VIDEO/#YOUTUBE, :, *, -)
 * into sloperKAraoke Song with timed reference_melody & word-synced lyrics_reference.
 */
export function parseUltraStarTxt(raw: string): Song {
  const lines = raw.split(/\r?\n/);
  let title = "UltraStar Song";
  let artist = "Unknown Artist";
  let bpm = 120;
  let gapMs = 0;
  let youtubeId: string | null = null;

  const melody: MelodyNote[] = [];
  const lyrics: LyricLine[] = [];
  let currentWords: LyricWord[] = [];

  const flushLine = () => {
    if (currentWords.length === 0) return;
    lyrics.push({
      start: currentWords[0].start,
      end: currentWords[currentWords.length - 1].end,
      text: currentWords.map((w) => w.word).join(" ").replace(/\s+([,.!?])/g, "$1"),
      words: currentWords,
    });
    currentWords = [];
  };

  // UltraStar beat duration: 60 / (BPM * 4) seconds per beat
  const beatToSec = (beat: number) => gapMs / 1000 + beat * (60 / (bpm * 4));

  // First pass for headers
  for (const line of lines) {
    const t = line.trim();
    if (!t.startsWith("#")) continue;
    const colon = t.indexOf(":");
    if (colon === -1) continue;
    const key = t.slice(1, colon).trim().toUpperCase();
    const val = t.slice(colon + 1).trim();
    if (key === "TITLE") title = val;
    else if (key === "ARTIST") artist = val;
    else if (key === "BPM") bpm = Math.max(40, parseFloat(val.replace(",", ".")) || 120);
    else if (key === "GAP") gapMs = parseFloat(val.replace(",", ".")) || 0;
    else if (key === "VIDEO" || key === "YOUTUBE") {
      const id = extractYtIdFromTag(val);
      if (id) youtubeId = id;
    }
  }

  // Second pass for notes & lyrics
  for (const line of lines) {
    const t = line.trim();
    if (!t || t.startsWith("#") || t === "E") continue;
    if (t.startsWith("-")) {
      flushLine();
      continue;
    }

    const type = t[0];
    if (type === ":" || type === "*" || type === "F" || type === "R" || type === "G") {
      const match = t.match(/^[*:FRG]\s+(-?\d+)\s+(\d+)\s+(-?\d+)\s?(.*)$/);
      if (!match) continue;
      const startBeat = parseInt(match[1], 10);
      const durBeats = Math.max(1, parseInt(match[2], 10));
      const usPitch = parseInt(match[3], 10);
      const syllable = (match[4] || "").trim();

      const startSec = Math.round(beatToSec(startBeat) * 100) / 100;
      const endSec = Math.round(beatToSec(startBeat + durBeats) * 100) / 100;
      // UltraStar pitch 0 is usually C4 (MIDI 60) or C3 (MIDI 48); +60 keeps it in vocal MIDI range
      const midi = usPitch + 60;
      const hz = Math.round(440 * Math.pow(2, (midi - 69) / 12) * 100) / 100;

      if (type !== "F") {
        melody.push({ start: startSec, end: endSec, midi, hz });
      }
      if (syllable) {
        currentWords.push({ word: syllable, start: startSec, end: endSec });
      }
    }
  }
  flushLine();

  const duration = melody.length > 0 ? Math.ceil(melody[melody.length - 1].end + 3) : 180;

  return {
    id: youtubeId ? `yt-${youtubeId}` : `us-${Date.now()}`,
    title,
    artist,
    cover_url: "linear-gradient(135deg, #8B5CF6 0%, #38BDF8 100%)",
    duration,
    genre: "UltraStar",
    language: "en",
    source_type: youtubeId ? "youtube" : "catalog_synth",
    youtube_id: youtubeId || undefined,
    lyrics_reference: lyrics,
    reference_melody: melody,
    has_word_sync: lyrics.some((l) => (l.words?.length || 0) > 0),
    is_demo: false,
    plays_count: 0,
    created_at: new Date().toISOString(),
  };
}
