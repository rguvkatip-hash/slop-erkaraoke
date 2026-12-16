import { Song, VocalAnalysisResult, VocalFrame } from "./types";

export const API_BASE = process.env.NEXT_PUBLIC_API_URL || "";

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("ai_karaoke_token");
}

export function setToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) localStorage.setItem("ai_karaoke_token", token);
  else localStorage.removeItem("ai_karaoke_token");
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers || {});
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    let msg = `Ошибка API (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export async function fetchSongs(params?: {
  q?: string;
  genre?: string;
  language?: string;
  sort?: string;
}): Promise<Song[]> {
  const sp = new URLSearchParams();
  if (params?.q) sp.set("q", params.q);
  if (params?.genre && params.genre !== "Все") sp.set("genre", params.genre);
  if (params?.language && params.language !== "all") sp.set("language", params.language);
  if (params?.sort) sp.set("sort", params.sort);
  const qs = sp.toString();
  const data = await apiFetch<{ songs: Song[] }>(`/api/songs${qs ? `?${qs}` : ""}`);
  return data.songs;
}

export async function fetchSongById(id: string): Promise<Song> {
  const data = await apiFetch<{ song: Song }>(`/api/songs/${encodeURIComponent(id)}`);
  return data.song;
}

export async function uploadAudioSong(formData: FormData): Promise<{ song_id: string; audio_url: string }> {
  return apiFetch("/api/songs/upload", {
    method: "POST",
    body: formData,
  });
}

export async function toggleFavoriteSong(songId: string): Promise<{ is_favorite: boolean }> {
  return apiFetch(`/api/favorites/${encodeURIComponent(songId)}`, { method: "POST" });
}

export async function analyzeVocalFrames(payload: {
  song_id?: string;
  frames: VocalFrame[];
  reference_melody?: Song["reference_melody"];
  weights?: Record<string, number>;
}): Promise<VocalAnalysisResult> {
  const data = await apiFetch<{ analysis: VocalAnalysisResult }>("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return data.analysis;
}

export async function savePerformance(payload: {
  song_id: string;
  is_public: boolean;
  final_score: number;
  pitch_score: number | null;
  timing_score: number;
  stability_score: number;
  completeness_score: number;
  dynamics_score: number;
  analysis_json: VocalAnalysisResult;
}) {
  return apiFetch<{ id: string; unlocked_achievements: Array<{ id: string; title: string; description: string; icon: string }> }>(
    "/api/performances",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
}

export async function registerUser(username: string, email: string, password: string) {
  const data = await apiFetch<{ token: string; user: { id: string; username: string; email: string; avatar: string; created_at: string } }>(
    "/api/auth/register",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, email, password }),
    }
  );
  setToken(data.token);
  return data.user;
}

export async function loginUser(email: string, password: string) {
  const data = await apiFetch<{ token: string; user: { id: string; username: string; email: string; avatar: string; created_at: string } }>(
    "/api/auth/login",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }
  );
  setToken(data.token);
  return data.user;
}

export async function fetchMe() {
  return apiFetch<{
    user: { id: string; username: string; email: string; avatar: string; created_at: string };
    stats: {
      total_songs: number;
      avg_score: number;
      best_score: number;
      avg_pitch: number | null;
      avg_timing: number;
    };
    performances: Array<Record<string, unknown>>;
    unlocked_achievements: Array<Record<string, unknown>>;
    all_achievements: Array<Record<string, unknown>>;
    favorites: string[];
  }>("/api/auth/me");
}

export async function deleteAccount() {
  return apiFetch<{ status: string }>("/api/users/me", { method: "DELETE" });
}

export async function updatePerformanceVisibility(perfId: string, is_public: boolean) {
  return apiFetch<{ is_public: boolean }>(`/api/performances/${encodeURIComponent(perfId)}/visibility`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ is_public }),
  });
}

export async function deletePerformance(perfId: string) {
  return apiFetch<{ status: string }>(`/api/performances/${encodeURIComponent(perfId)}`, {
    method: "DELETE",
  });
}

export async function fetchLeaderboard(period: "all" | "week" | "month" = "all") {
  return apiFetch<{
    leaders: Array<{
      rank: number;
      id: string;
      username: string;
      avatar: string;
      best_score: number;
      songs_count: number;
      avg_score: number;
    }>;
    top_performances: Array<{
      id: string;
      final_score: number;
      created_at: string;
      username: string;
      avatar: string;
      song_title: string;
      song_artist: string;
    }>;
  }>(`/api/leaderboard?period=${period}`);
}

export async function fetchChallenges() {
  return apiFetch<{
    challenges: Array<{
      id: string;
      creator_id: string;
      creator_name: string;
      song_id: string;
      song_title: string;
      song_artist: string;
      title: string;
      target_score: number;
      created_at: string;
    }>;
  }>("/api/challenges");
}

export async function createChallenge(song_id: string, title: string, target_score: number) {
  return apiFetch<{ id: string }>("/api/challenges", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ song_id, title, target_score }),
  });
}


export async function createPartyRoom(host_name: string) {
  return apiFetch<{ room_code: string; participant_id: string; host_secret: string; host_name: string }>(
    "/api/party/create",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ host_name }),
    }
  );
}

export async function fetchPartyRoom(room_code: string) {
  return apiFetch<{
    room: {
      code: string;
      max_players: number;
      host_id: string;
      current_song: Song | null;
      playback: { is_playing: boolean; current_time: number };
      participants: Array<{
        id: string;
        nickname: string;
        is_host: boolean;
        score: number;
        pitch_note: string;
        is_singing: boolean;
      }>;
      suggestions: Array<{
        id: string;
        song_id: string;
        title: string;
        artist: string;
        source_type: string;
        youtube_id?: string | null;
        suggested_by: string;
        created_at: string;
      }>;
    };
  }>(`/api/party/${encodeURIComponent(room_code)}`);
}


export async function autoFetchLyrics(q: string, duration = 180) {
  return apiFetch<{
    found: boolean;
    synced?: boolean;
    title?: string;
    artist?: string;
    lyrics: Song["lyrics_reference"];
    melody: Song["reference_melody"];
  }>(`/api/lyrics/auto?q=${encodeURIComponent(q)}&duration=${duration}`);
}
