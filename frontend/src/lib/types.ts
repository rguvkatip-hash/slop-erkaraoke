export interface LyricWord {
  word: string;
  start: number;
  end: number;
}

export interface LyricLine {
  start: number;
  end: number;
  text: string;
  words?: LyricWord[];
}

export interface MelodyNote {
  start: number;
  end: number;
  midi: number;
  hz: number;
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  cover_url: string;
  duration: number;
  genre: string;
  language: string;
  source_type: "catalog_synth" | "upload" | "youtube";
  reference_audio?: string | null;
  lyrics_reference: LyricLine[];
  reference_melody: MelodyNote[];
  has_word_sync: boolean;
  is_demo: boolean;
  plays_count: number;
  is_favorite?: boolean;
  created_at: string;
  youtube_id?: string;
}

export interface VocalFrame {
  time: number;
  rms: number;
  f0: number | null;
  confidence: number;
}

export interface TimelinePoint {
  time: number;
  userHz: number;
  refHz: number | null;
  accuracy: number | null;
}

export interface VocalAnalysisResult {
  final_score: number;
  verdict: string;
  metrics: {
    pitch_accuracy: number | null;
    timing_accuracy: number;
    note_stability: number;
    completeness: number;
    dynamics: number;
  };
  weights: {
    pitch: number;
    timing: number;
    stability: number;
    completeness: number;
    dynamics: number;
  };
  warnings: string[];
  timeline: TimelinePoint[];
  best_fragment: { time_sec: number; accuracy: number; label: string } | null;
  weakest_fragment: { time_sec: number; accuracy: number; label: string } | null;
  recommendations: string[];
  note_hits: number;
  note_total: number;
}

export interface UserProfile {
  id: string;
  username: string;
  email: string;
  avatar: string;
  created_at: string;
}

export interface PerformanceRecord {
  id: string;
  user_id: string;
  song_id: string;
  song_title?: string;
  song_artist?: string;
  created_at: string;
  is_public: number | boolean;
  final_score: number;
  pitch_score: number | null;
  timing_score: number;
  stability_score: number;
  completeness_score: number;
  dynamics_score: number;
  analysis_json: string;
}

export interface Achievement {
  id: string;
  code: string;
  title: string;
  description: string;
  icon: string;
  unlocked_at?: string;
}

export interface LeaderEntry {
  rank: number;
  id: string;
  username: string;
  avatar: string;
  best_score: number;
  songs_count: number;
  avg_score: number;
}
