"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Crown,
  Copy,
  Check,
  Mic,
  MicOff,
  Play,
  Pause,
  Plus,
  Trash2,
  Users,
  VolumeX,
  Music2,
  Send,
  Trophy,
  Video,
  CheckCircle2,
  Clock,
  ArrowLeft,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { API_BASE, autoFetchLyrics, fetchSongs } from "@/lib/api";
import { Song } from "@/lib/types";
import { computeRms, DemoSynthPlayer, detectPitchYin, hzToNoteName } from "@/lib/yin";
import { parseUltraStarTxt } from "@/lib/ultrastar";
import PitchLaneCanvas from "@/components/PitchLaneCanvas";

interface PartyParticipant {
  id: string;
  nickname: string;
  is_host: boolean;
  role?: string;
  score: number;
  pitch_note: string;
  is_singing: boolean;
  is_ready?: boolean;
}

interface PartySuggestion {
  id: string;
  song_id: string;
  title: string;
  artist: string;
  source_type: string;
  youtube_id?: string | null;
  suggested_by: string;
  created_at: string;
}

interface PartyRoomState {
  code: string;
  max_players: number;
  host_id: string;
  phase: "lobby" | "ready_check" | "playing";
  current_song: Song | null;
  playback: { is_playing: boolean; current_time: number };
  participants: PartyParticipant[];
  suggestions: PartySuggestion[];
}

function extractYouTubeId(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (u.hostname.includes("youtu.be")) return u.pathname.slice(1).split("/")[0] || null;
    if (u.hostname.includes("youtube.com")) {
      if (u.pathname.startsWith("/shorts/")) return u.pathname.split("/")[2] || null;
      if (u.pathname.startsWith("/embed/")) return u.pathname.split("/")[2] || null;
      return u.searchParams.get("v");
    }
  } catch {
    return null;
  }
  return null;
}

export default function PartyRoomPage() {
  const params = useParams<{ code: string }>();
  const roomCode = (params.code || "").toUpperCase().trim();

  const [auth, setAuth] = useState<{ participant_id: string; host_secret: string; nickname: string } | null>(null);
  const [nickInput, setNickInput] = useState("");
  const [room, setRoom] = useState<PartyRoomState | null>(null);
  const [wsError, setWsError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Catalog & Suggestions
  const [catalog, setCatalog] = useState<Song[]>([]);
  const [ytInput, setYtInput] = useState("");
  const [ytTitleInput, setYtTitleInput] = useState("");
  const [usText, setUsText] = useState("");
  const [usError, setUsError] = useState<string | null>(null);

  // Local Playback & Mic
  const [micEnabled, setMicEnabled] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [localTime, setLocalTime] = useState(0);
  const [liveScore, setLiveScore] = useState(0);
  const [liveNote, setLiveNote] = useState("—");
  const [liveHz, setLiveHz] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [lyricOffset, setLyricOffset] = useState(0);
  const [ytIsPlaying, setYtIsPlaying] = useState(true);
  const [pauseMenuOpen, setPauseMenuOpen] = useState(false);
  const [resumeCountdown, setResumeCountdown] = useState<number | null>(null);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);
  const [micSampleRate, setMicSampleRate] = useState(48000);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<{
    getCurrentTime?: () => number;
    getPlayerState?: () => number;
    playVideo?: () => void;
    pauseVideo?: () => void;
    seekTo?: (sec: number, allowSeekAhead?: boolean) => void;
  } | null>(null);
  const lyricOffsetRef = useRef(0);
  useEffect(() => {
    lyricOffsetRef.current = lyricOffset;
  }, [lyricOffset]);

  const wsRef = useRef<WebSocket | null>(null);
  const synthRef = useRef<DemoSynthPlayer | null>(null);
  const lastNoteIdxRef = useRef(-1);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const localTimeRef = useRef(0);
  const roomRef = useRef<PartyRoomState | null>(null);
  const earnedHitsRef = useRef(0);
  const totalNoteTicksRef = useRef(0);
  const liveScoreRef = useRef(0);
  const ytIsPlayingRef = useRef(true);
  useEffect(() => {
    ytIsPlayingRef.current = ytIsPlaying;
  }, [ytIsPlaying]);

  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  useEffect(() => {
    localTimeRef.current = localTime;
  }, [localTime]);

  useEffect(() => {
    fetchSongs().then(setCatalog).catch(() => setCatalog([]));
    try {
      const saved =
        localStorage.getItem(`party_auth_${roomCode}`) ||
        sessionStorage.getItem(`party_auth_${roomCode}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        setAuth(parsed);
        localStorage.setItem("sloper_active_party", JSON.stringify({ ...parsed, room_code: roomCode }));
      }
    } catch {
      // ignore
    }
  }, [roomCode]);

  const myParticipant = room?.participants.find((p) => p.id === auth?.participant_id);
  const isHost = Boolean(myParticipant?.is_host || auth?.host_secret);
  const phase = room?.phase || "lobby";

  // Connect WebSocket once auth is ready
  useEffect(() => {
    if (!auth || !roomCode) return;

    const wsBase = API_BASE
      ? API_BASE.replace(/^http/, "ws")
      : window.location.origin.replace(/^http/, "ws");
    const url = `${wsBase}/ws/party/${encodeURIComponent(roomCode)}?nickname=${encodeURIComponent(
      auth.nickname
    )}&participant_id=${encodeURIComponent(auth.participant_id)}&host_secret=${encodeURIComponent(
      auth.host_secret || ""
    )}`;

    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.room) {
          setRoom((prev) => {
            if (prev?.current_song?.id !== msg.room.current_song?.id || prev?.phase !== msg.room.phase) {
              if (msg.room.phase === "ready_check" || msg.room.phase === "lobby") {
                setLocalTime(0);
                lastNoteIdxRef.current = -1;
                earnedHitsRef.current = 0;
                totalNoteTicksRef.current = 0;
                liveScoreRef.current = 0;
                setLiveScore(0);
                setPauseMenuOpen(false);
                setResumeCountdown(null);
                setYtIsPlaying(true);
                if (typeof document !== "undefined" && document.fullscreenElement) {
                  void document.exitFullscreen().catch(() => {});
                  setIsFullscreen(false);
                }
              }
            }
            return msg.room;
          });
          if (msg.type === "playback_sync" && msg.room.playback) {
            setLocalTime(msg.room.playback.current_time || 0);
          }
        }
      } catch {
        // ignore
      }
    };

    ws.onclose = (ev) => {
      if (ev.code === 4004) setWsError("Комната не найдена или закрыта.");
      else if (ev.code === 4008) setWsError("Комната заполнена (максимум 8 участников).");
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [auth, roomCode]);

  // Toggle Microphone (100% local analysis — zero voice streaming!)
  const toggleMic = async () => {
    setMicError(null);
    if (micEnabled) {
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
      await micCtxRef.current?.close().catch(() => {});
      micCtxRef.current = null;
      analyserRef.current = null;
      setAnalyserNode(null);
      setMicEnabled(false);
      setLiveNote("—");
      setLiveHz(null);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const ctx = new AudioContext();
      micCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      src.connect(analyser);
      analyserRef.current = analyser;
      setMicSampleRate(ctx.sampleRate);
      setAnalyserNode(analyser);
      setMicEnabled(true);
    } catch {
      setMicError("Разрешите доступ к микрофону в браузере, чтобы получать баллы.");
    }
  };

  useEffect(() => {
    return () => {
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      void micCtxRef.current?.close().catch(() => {});
      synthRef.current?.stopAll();
    };
  }, []);

  // Fast local YIN Pitch (100ms) + WebSocket score broadcast (every 400ms)
  useEffect(() => {
    if (!micEnabled) return;
    const buf = new Float32Array(2048);
    let tickCount = 0;

    const timer = setInterval(() => {
      if (!analyserRef.current || !micCtxRef.current) return;
      analyserRef.current.getFloatTimeDomainData(buf);
      const rms = computeRms(buf);
      const isSinging = rms > 0.01;

      let noteStr = "—";
      let detectedHz: number | null = null;

      if (isSinging) {
        const { f0, confidence } = detectPitchYin(buf, micCtxRef.current.sampleRate, 75, 1000, 0.2);
        if (f0 && confidence >= 0.45) {
          detectedHz = f0;
          noteStr = hzToNoteName(f0);
        }
      }

      setLiveHz(detectedHz);
      setLiveNote(noteStr);

      const song = roomRef.current?.current_song;
      const melody = song?.reference_melody || [];
      const t = localTimeRef.current;
      const activelyPlaying =
        roomRef.current?.phase === "playing" &&
        (song?.source_type === "youtube" ? ytIsPlayingRef.current : Boolean(roomRef.current?.playback?.is_playing));

      if (activelyPlaying && melody.length > 0) {
        const refNote = melody.find((n) => t >= n.start - 0.14 && t <= n.end + 0.14);
        if (refNote) {
          totalNoteTicksRef.current += 1;
          if (detectedHz) {
            const userMidi = 69 + 12 * Math.log2(detectedHz / 440);
            let folded = userMidi;
            while (folded - refNote.midi > 6) folded -= 12;
            while (refNote.midi - folded > 6) folded += 12;
            const semitoneDiff = Math.abs(folded - refNote.midi);
            if (semitoneDiff <= 1.5) {
              earnedHitsRef.current += 1;
            } else if (semitoneDiff <= 2.4) {
              earnedHitsRef.current += 0.4;
            }
          }
          const expectedTotal = Math.max(20, totalNoteTicksRef.current);
          const pct = Math.min(100, Math.round((earnedHitsRef.current / expectedTotal) * 1000) / 10);
          liveScoreRef.current = pct;
          setLiveScore(pct);
        }

        tickCount++;
        if (tickCount % 4 === 0 && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: "score_update",
              score: liveScoreRef.current,
              pitch_note: noteStr,
              is_singing: isSinging,
            })
          );
        }
      }
    }, 100);

    return () => clearInterval(timer);
  }, [micEnabled]);

  // Real YouTube IFrame Player API sync (locks localTime 1:1 to YouTube video playback!)
  useEffect(() => {
    const song = room?.current_song;
    if (room?.phase !== "playing" || !song || song.source_type !== "youtube" || !song.youtube_id) {
      ytPlayerRef.current = null;
      return;
    }

    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const initPlayer = () => {
      if (cancelled || !ytHostRef.current) return;
      const YT = (window as unknown as {
        YT?: { Player?: new (el: HTMLElement, opts: Record<string, unknown>) => unknown };
      }).YT;
      if (!YT?.Player) return;

      ytHostRef.current.innerHTML = "";
      const mountEl = document.createElement("div");
      mountEl.className = "h-full w-full";
      ytHostRef.current.appendChild(mountEl);

      new YT.Player(mountEl, {
        videoId: song.youtube_id,
        width: "100%",
        height: "100%",
        playerVars: { autoplay: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: (ev: { target: { getCurrentTime?: () => number; playVideo?: () => void; pauseVideo?: () => void } }) => {
            if (cancelled) return;
            ytPlayerRef.current = ev.target;
            ev.target.playVideo?.();
            setYtIsPlaying(true);
            pollTimer = setInterval(() => {
              const t = ytPlayerRef.current?.getCurrentTime?.();
              if (typeof t === "number" && Number.isFinite(t)) {
                setLocalTime(Math.max(0, t + lyricOffsetRef.current));
              }
            }, 60);
          },
          onStateChange: (ev: { data: number }) => {
            if (cancelled) return;
            // 1 = PLAYING, 2 = PAUSED, 3 = BUFFERING
            if (ev.data === 1) {
              setYtIsPlaying(true);
              setPauseMenuOpen(false);
            } else if (ev.data === 2) {
              setYtIsPlaying(false);
              setPauseMenuOpen(true);
            } else if (ev.data === 3) {
              setYtIsPlaying(false);
            }
          },
        },
      });
    };

    const win = window as unknown as { YT?: { Player?: unknown }; onYouTubeIframeAPIReady?: () => void };
    if (win.YT?.Player) {
      initPlayer();
    } else {
      const prevCb = win.onYouTubeIframeAPIReady;
      win.onYouTubeIframeAPIReady = () => {
        prevCb?.();
        initPlayer();
      };
      if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        const tag = document.createElement("script");
        tag.src = "https://www.youtube.com/iframe_api";
        document.head.appendChild(tag);
      }
    }

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [room?.phase, room?.current_song?.id, room?.current_song?.youtube_id]);

  // Synchronized Demo Synth & Timer when phase === 'playing' (for catalog_synth only; YouTube uses YT API above!)
  useEffect(() => {
    const song = room?.current_song;
    const playing = room?.phase === "playing" && Boolean(room?.playback?.is_playing);
    if (!song || !playing || song.source_type === "youtube") {
      synthRef.current?.stopAll();
      return;
    }

    if (song.source_type === "catalog_synth") {
      if (!synthRef.current) synthRef.current = new DemoSynthPlayer();
      synthRef.current.ensureContext();
      synthRef.current.setVolume(0.75);
    }

    const interval = setInterval(() => {
      setLocalTime((prev) => {
        const next = prev + 0.1;
        if (song.source_type === "catalog_synth") {
          const melody = song.reference_melody || [];
          const noteIdx = melody.findIndex((n) => next >= n.start && next <= n.end);
          if (noteIdx !== -1 && noteIdx !== lastNoteIdxRef.current) {
            lastNoteIdxRef.current = noteIdx;
            const n = melody[noteIdx];
            synthRef.current?.playNote(n.midi, n.end - n.start, 0);
          }
        }
        if (next >= (song.duration || 40)) {
          lastNoteIdxRef.current = -1;
          return 0;
        }
        return next;
      });
    }, 100);

    return () => {
      clearInterval(interval);
      synthRef.current?.stopAll();
    };
  }, [room?.current_song, room?.phase, room?.playback?.is_playing]);

  const activeLineIdx = useMemo(() => {
    const lyrics = room?.current_song?.lyrics_reference || [];
    if (lyrics.length === 0) return -1;
    const exact = lyrics.findIndex((l) => localTime >= l.start && localTime <= l.end);
    if (exact >= 0) return exact;
    const upcoming = lyrics.findIndex((l) => localTime < l.start);
    return upcoming >= 0 ? upcoming : lyrics.length - 1;
  }, [room?.current_song, localTime]);

  const handleJoinInline = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nickInput.trim()) return;
    const pid = `guest-${Math.random().toString(36).slice(2, 10)}`;
    const nextAuth = { room_code: roomCode, participant_id: pid, host_secret: "", nickname: nickInput.trim() };
    sessionStorage.setItem(`party_auth_${roomCode}`, JSON.stringify(nextAuth));
    localStorage.setItem(`party_auth_${roomCode}`, JSON.stringify(nextAuth));
    localStorage.setItem("sloper_active_party", JSON.stringify(nextAuth));
    setAuth(nextAuth);
  };

  const exitToPartyLobby = () => {
    setPauseMenuOpen(false);
    setResumeCountdown(null);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
    if (isHost) {
      wsRef.current?.send(JSON.stringify({ type: "back_to_lobby" }));
    }
  };

  const copyInviteLink = async () => {
    const link = `${window.location.origin}/party?code=${roomCode}`;
    await navigator.clipboard.writeText(link).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const suggestCatalogSong = (s: Song) => {
    wsRef.current?.send(
      JSON.stringify({
        type: "suggest_song",
        song_id: s.id,
        title: s.title,
        artist: s.artist,
        source_type: s.source_type,
      })
    );
  };

  const resolveYouTubeWithLyrics = async (ytId: string, rawTitle: string, rawArtist: string): Promise<Song> => {
    let title = rawTitle;
    let artist = rawArtist;
    if (!title || title.startsWith("YouTube (")) {
      try {
        const oe = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${ytId}&format=json`);
        if (oe.ok) {
          const d = await oe.json();
          if (d.title) title = d.title;
          if (d.author_name) artist = d.author_name.replace(/\s*-\s*Topic$/i, "");
        }
      } catch {
        // ignore
      }
    }

    const cleanQuery = `${artist !== "YouTube" ? artist + " " : ""}${title}`
      .replace(/\(official.*?\)|\[official.*?\]|official video|lyrics|hd|4k/gi, "")
      .trim();

    let lyrics: Song["lyrics_reference"] = [];
    let melody: Song["reference_melody"] = [];
    try {
      const lyr = await autoFetchLyrics(cleanQuery || title, 180);
      if (lyr.found) {
        lyrics = lyr.lyrics;
        melody = lyr.melody;
      }
    } catch {
      // ignore
    }

    const duration = lyrics.length > 0 ? Math.ceil(lyrics[lyrics.length - 1].end + 3) : 180;
    return {
      id: `yt-${ytId}`,
      title: title || `YouTube (${ytId})`,
      artist: artist || "YouTube",
      cover_url: "linear-gradient(135deg, #EF4444 0%, #8B5CF6 100%)",
      duration,
      genre: "YouTube",
      language: "ru",
      source_type: "youtube",
      youtube_id: ytId,
      lyrics_reference: lyrics,
      reference_melody: melody,
      has_word_sync: lyrics.some((l) => (l.words?.length || 0) > 0),
      is_demo: false,
      plays_count: 0,
      created_at: new Date().toISOString(),
    };
  };

  const handleYouTubeAction = async (action: "suggest" | "launch") => {
    const ytId = extractYouTubeId(ytInput);
    if (!ytId) return;
    const title = ytTitleInput.trim();
    setYtInput("");
    setYtTitleInput("");

    if (action === "launch" && isHost) {
      const ytSong = await resolveYouTubeWithLyrics(ytId, title, "YouTube");
      selectSongAsHost(ytSong);
    } else {
      wsRef.current?.send(
        JSON.stringify({
          type: "suggest_song",
          song_id: `yt-${ytId}`,
          title: title || `YouTube (${ytId})`,
          artist: "YouTube",
          source_type: "youtube",
          youtube_id: ytId,
        })
      );
    }
  };

  const handleUltraStarLaunch = () => {
    setUsError(null);
    if (!usText.trim()) return;
    const parsed = parseUltraStarTxt(usText);
    if (parsed.reference_melody.length === 0) {
      setUsError("В файле не найдены ноты UltraStar (: или * строки).");
      return;
    }
    if (isHost) {
      selectSongAsHost(parsed);
      setUsText("");
    }
  };

  const selectSongAsHost = (songObj: Song, suggestionId?: string) => {
    if (!isHost) return;
    wsRef.current?.send(
      JSON.stringify({
        type: "select_song",
        song: songObj,
        suggestion_id: suggestionId,
      })
    );
  };

  const selectSuggestionAsHost = async (sug: PartySuggestion) => {
    if (!isHost) return;
    if (sug.source_type === "youtube" && sug.youtube_id) {
      const ytSong = await resolveYouTubeWithLyrics(sug.youtube_id, sug.title, sug.artist);
      selectSongAsHost(ytSong, sug.id);
      return;
    }
    const found = catalog.find((c) => c.id === sug.song_id);
    if (found) selectSongAsHost(found, sug.id);
  };

  const toggleReady = () => {
    wsRef.current?.send(
      JSON.stringify({
        type: "player_ready",
        ready: !myParticipant?.is_ready,
      })
    );
  };

  // 3-2-1 Resume Countdown Timer
  useEffect(() => {
    if (resumeCountdown === null) return;
    if (resumeCountdown <= 0) {
      setResumeCountdown(null);
      setPauseMenuOpen(false);
      if (room?.current_song?.source_type === "youtube") {
        ytPlayerRef.current?.playVideo?.();
        setYtIsPlaying(true);
      } else if (isHost) {
        wsRef.current?.send(
          JSON.stringify({ type: "playback_sync", is_playing: true, current_time: localTimeRef.current })
        );
      }
      return;
    }
    const timer = setTimeout(() => {
      setResumeCountdown((c) => (c !== null ? c - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [resumeCountdown, isHost, room?.current_song?.source_type]);

  const openPauseMenu = () => {
    if (room?.current_song?.source_type === "youtube") {
      ytPlayerRef.current?.pauseVideo?.();
      setYtIsPlaying(false);
    } else if (isHost) {
      wsRef.current?.send(
        JSON.stringify({ type: "playback_sync", is_playing: false, current_time: localTimeRef.current })
      );
    }
    setResumeCountdown(null);
    setPauseMenuOpen(true);
  };

  const handleResumeWithCountdown = () => {
    setPauseMenuOpen(false);
    setResumeCountdown(3);
  };

  const handleRestartSong = () => {
    setLocalTime(0);
    lastNoteIdxRef.current = -1;
    earnedHitsRef.current = 0;
    totalNoteTicksRef.current = 0;
    liveScoreRef.current = 0;
    setLiveScore(0);
    if (room?.current_song?.source_type === "youtube") {
      ytPlayerRef.current?.seekTo?.(0, true);
      ytPlayerRef.current?.pauseVideo?.();
    } else if (isHost) {
      wsRef.current?.send(JSON.stringify({ type: "playback_sync", is_playing: false, current_time: 0 }));
    }
    setPauseMenuOpen(false);
    setResumeCountdown(3);
  };

  const toggleHostPlayback = () => {
    if (!room) return;
    const currentlyPlaying =
      room.current_song?.source_type === "youtube" ? ytIsPlaying : Boolean(room.playback.is_playing);
    if (currentlyPlaying) {
      openPauseMenu();
    } else {
      handleResumeWithCountdown();
    }
  };

  const toggleFullscreen = async () => {
    if (!stageRef.current) return;
    if (!document.fullscreenElement) {
      await stageRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  if (!auth) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <form onSubmit={handleJoinInline} className="rounded-3xl border border-white/10 bg-[#171724] p-7 space-y-5">
          <div className="space-y-1">
            <span className="font-mono text-xs text-[#38BDF8]">КОМНАТА {roomCode}</span>
            <h1 className="font-display text-2xl font-bold text-white">Введите ваш никнейм</h1>
            <p className="text-xs text-[#A1A1AA]">
              Вы входите как <strong>Слопер</strong>: сможете предлагать песни, нажимать Ready и соревноваться в рейтинге.
            </p>
          </div>
          <input
            type="text"
            required
            maxLength={24}
            value={nickInput}
            onChange={(e) => setNickInput(e.target.value)}
            placeholder="Ваш никнейм"
            className="w-full rounded-xl border border-white/10 bg-[#11111B] px-4 py-3 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] py-3 text-sm font-semibold text-white cursor-pointer"
          >
            Войти в пати
          </button>
        </form>
      </div>
    );
  }

  if (wsError) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-white">{wsError}</h1>
        <Link href="/party" className="inline-block rounded-xl bg-[#8B5CF6] px-5 py-2.5 text-sm font-semibold text-white">
          Создать новую комнату
        </Link>
      </div>
    );
  }

  const currentSong = room?.current_song;
  const readyCount = (room?.participants || []).filter((p) => p.is_ready).length;
  const totalCount = room?.participants.length || 1;

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#09090F] py-6 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* LEFT / MAIN STAGE (8 cols) */}
        <div className="lg:col-span-8 space-y-6 min-w-0">
          {/* Room Header */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#171724] p-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#8B5CF6]/20 px-2.5 py-1 font-mono text-xs font-bold text-[#A855F7]">
                  КОД: {roomCode}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                    isHost
                      ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                      : "bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/30"
                  }`}
                >
                  {isHost && <Crown className="h-3.5 w-3.5" />}
                  <span>{isHost ? "Главный" : "Слопер"}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-[#A1A1AA]">
                  <Users className="h-3.5 w-3.5 text-[#38BDF8]" />
                  <span>{totalCount}/8</span>
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-[#22C55E]">
                  <VolumeX className="h-3.5 w-3.5" />
                  <span>Голоса других выключены</span>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => void copyInviteLink()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/15 bg-[#11111B] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#38BDF8] cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#22C55E]" /> : <Copy className="h-3.5 w-3.5 text-[#38BDF8]" />}
                <span>{copied ? "Скопировано!" : "Ссылка для друзей"}</span>
              </button>

              <button
                type="button"
                onClick={() => void toggleMic()}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
                  micEnabled
                    ? "bg-[#22C55E]/20 text-[#22C55E] border border-[#22C55E]/40"
                    : "bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white"
                }`}
              >
                {micEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                <span>{micEnabled ? `Микрофон (${liveNote})` : "Включить микрофон"}</span>
              </button>
            </div>
          </div>

          {micError && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
              {micError}
            </div>
          )}

          {/* PHASE 2: READY CHECK SCREEN */}
          {phase === "ready_check" && currentSong && (
            <div className="rounded-3xl border border-[#8B5CF6]/40 bg-gradient-to-br from-[#171724] to-[#11111B] p-6 sm:p-8 space-y-6 text-center">
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#38BDF8]/15 px-3 py-1 text-xs font-semibold text-[#38BDF8]">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Ожидание готовности ({readyCount} / {totalCount})</span>
                </span>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mt-2">
                  {currentSong.title}
                </h2>
                <p className="text-sm text-[#A1A1AA]">{currentSong.artist}</p>
              </div>

              {/* Players Ready Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-left">
                {(room?.participants || []).map((p) => (
                  <div
                    key={p.id}
                    className={`rounded-xl border p-3 flex items-center justify-between gap-2 ${
                      p.is_ready
                        ? "border-[#22C55E]/50 bg-[#22C55E]/10"
                        : "border-white/10 bg-[#09090F]/70"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-white">{p.nickname}</p>
                      <p className="text-[10px] text-[#A1A1AA]">{p.is_host ? "Главный" : "Слопер"}</p>
                    </div>
                    {p.is_ready ? (
                      <CheckCircle2 className="h-5 w-5 text-[#22C55E] shrink-0" />
                    ) : (
                      <Clock className="h-4 w-4 text-[#A1A1AA] shrink-0" />
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={toggleReady}
                  className={`inline-flex items-center gap-2 rounded-2xl px-8 py-4 text-base font-bold transition-all cursor-pointer ${
                    myParticipant?.is_ready
                      ? "bg-[#22C55E] text-[#09090F] shadow-lg shadow-[#22C55E]/30"
                      : "bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white shadow-xl shadow-[#8B5CF6]/30 hover:scale-[1.02]"
                  }`}
                >
                  <CheckCircle2 className="h-5 w-5" />
                  <span>{myParticipant?.is_ready ? "Готов! (Нажмите чтобы отменить)" : "READY / Я ГОТОВ!"}</span>
                </button>

                {isHost && (
                  <>
                    <button
                      type="button"
                      onClick={() => wsRef.current?.send(JSON.stringify({ type: "force_start" }))}
                      className="rounded-xl border border-white/15 bg-[#171724] px-4 py-3 text-xs font-semibold text-white hover:border-[#38BDF8] cursor-pointer"
                    >
                      Старт без ожидания
                    </button>
                    <button
                      type="button"
                      onClick={() => wsRef.current?.send(JSON.stringify({ type: "back_to_lobby" }))}
                      className="rounded-xl border border-white/15 bg-[#171724] px-4 py-3 text-xs font-semibold text-[#A1A1AA] hover:text-white cursor-pointer"
                    >
                      Сменить песню
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* PHASE 3: FULL-VIEWPORT IMMERSIVE PLAYING STAGE */}
          {phase === "playing" && currentSong && (
            <div
              ref={stageRef}
              className="fixed inset-0 z-50 flex flex-col bg-[#09090F] overflow-hidden"
            >
              {/* Floating Top Bar */}
              <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#09090F]/80 backdrop-blur-md px-4 sm:px-6 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  {isHost ? (
                    <button
                      type="button"
                      onClick={exitToPartyLobby}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#171724] px-3 py-1.5 text-xs font-medium text-white hover:border-[#8B5CF6] cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>В лобби комнаты</span>
                    </button>
                  ) : (
                    <Link
                      href="/party"
                      onClick={() => {
                        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#171724] px-3 py-1.5 text-xs font-medium text-white hover:border-[#8B5CF6]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>В лобби</span>
                    </Link>
                  )}
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-sm sm:text-base font-bold text-white">{currentSong.title}</h2>
                    <p className="truncate text-xs text-[#A1A1AA]">{currentSong.artist}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="hidden sm:flex items-center gap-1 rounded-xl border border-white/15 bg-[#171724] px-2.5 py-1 text-xs">
                    <span className="text-[#A1A1AA]">Синхр:</span>
                    <button
                      type="button"
                      onClick={() => setLyricOffset((o) => Math.round((o - 0.5) * 10) / 10)}
                      className="px-1.5 text-white hover:text-[#38BDF8] cursor-pointer"
                    >
                      −0.5с
                    </button>
                    <span className="font-mono text-[#38BDF8]">{lyricOffset > 0 ? `+${lyricOffset}с` : `${lyricOffset}с`}</span>
                    <button
                      type="button"
                      onClick={() => setLyricOffset((o) => Math.round((o + 0.5) * 10) / 10)}
                      className="px-1.5 text-white hover:text-[#38BDF8] cursor-pointer"
                    >
                      +0.5с
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => void toggleMic()}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                      micEnabled
                        ? "bg-[#22C55E]/20 text-[#22C55E] border border-[#22C55E]/40"
                        : "bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white"
                    }`}
                  >
                    {micEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                    <span>{micEnabled ? `Микрофон (${liveNote})` : "Включить микрофон"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleHostPlayback}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#A855F7] cursor-pointer"
                  >
                    {(currentSong.source_type === "youtube" ? ytIsPlaying : room?.playback.is_playing) ? (
                      <Pause className="h-3.5 w-3.5" />
                    ) : (
                      <Play className="h-3.5 w-3.5 fill-current" />
                    )}
                    <span>
                      {(currentSong.source_type === "youtube" ? ytIsPlaying : room?.playback.is_playing)
                        ? "Пауза"
                        : "Продолжить"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    aria-label="На весь экран"
                    className="rounded-xl border border-white/15 bg-[#171724] p-2 text-white hover:border-[#38BDF8] cursor-pointer"
                  >
                    {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Full-Screen Video / Stage Area */}
              <div className="relative flex-1 w-full bg-black overflow-hidden flex items-center justify-center">
                {currentSong.source_type === "youtube" && currentSong.youtube_id ? (
                  <div ref={ytHostRef} className="h-full w-full" />
                ) : (
                  <div className="absolute inset-0 bg-gradient-to-br from-[#09090F] via-[#11111B] to-[#1E1B4B]" />
                )}

                {/* AllKaraoke Horizontal Pitch Lane Overlay */}
                <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 z-10 px-2 sm:px-8">
                  <PitchLaneCanvas
                    currentTime={localTime}
                    liveHz={liveHz}
                    analyser={analyserNode}
                    micSampleRate={micSampleRate}
                    micEnabled={micEnabled}
                    referenceMelody={currentSong.reference_melody || []}
                    isPlaying={
                      currentSong.source_type === "youtube"
                        ? ytIsPlaying && !pauseMenuOpen && resumeCountdown === null
                        : Boolean(room?.playback.is_playing) && !pauseMenuOpen && resumeCountdown === null
                    }
                    className="border-0 bg-black/25 backdrop-blur-[1px]"
                  />
                </div>

                {/* Floating Top-Right Live Scoreboard */}
                <aside className="fixed top-16 right-4 z-30 w-60 sm:w-72 rounded-2xl border border-[#8B5CF6]/45 bg-[#09090F]/85 p-3.5 shadow-2xl backdrop-blur-xl">
                  <div className="flex items-center justify-between border-b border-white/10 pb-2 mb-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <Trophy className="h-3.5 w-3.5 text-[#A855F7]" />
                      <span>Баллы</span>
                    </div>
                    <span className="font-mono text-[11px] text-[#38BDF8]">{totalCount}/8</span>
                  </div>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {(room?.participants || []).map((p, idx) => {
                      const isLeader = idx === 0 && p.score > 0;
                      const isMe = p.id === auth.participant_id;
                      return (
                        <div
                          key={p.id}
                          className={`rounded-lg px-2.5 py-1.5 border ${
                            isLeader
                              ? "border-[#22C55E]/50 bg-[#22C55E]/15"
                              : isMe
                              ? "border-[#8B5CF6]/45 bg-[#8B5CF6]/15"
                              : "border-white/5 bg-[#171724]/75"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-mono font-bold text-[#A1A1AA]">#{idx + 1}</span>
                              {isLeader && <Crown className="h-3 w-3 text-amber-400 shrink-0" />}
                              <span className="truncate font-semibold text-white">{p.nickname}</span>
                            </div>
                            <span className="font-mono font-bold text-[#22C55E] shrink-0">{p.score}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </aside>
              </div>

              {/* 3-2-1 Resume Countdown Overlay */}
              {resumeCountdown !== null && resumeCountdown > 0 && (
                <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/65 backdrop-blur-sm">
                  <p className="text-xs uppercase tracking-widest text-[#38BDF8] mb-2">Приготовьтесь</p>
                  <div className="font-display text-8xl font-extrabold bg-gradient-to-r from-[#38BDF8] via-[#A855F7] to-[#EC4899] bg-clip-text text-transparent">
                    {resumeCountdown}
                  </div>
                </div>
              )}

              {/* Pause Menu Overlay */}
              {pauseMenuOpen && resumeCountdown === null && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4">
                  <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#171724] p-7 text-center space-y-5 shadow-2xl">
                    <div className="space-y-1">
                      <span className="text-xs font-semibold uppercase tracking-widest text-[#A855F7]">Пауза</span>
                      <h3 className="font-display text-xl font-bold text-white truncate">{currentSong.title}</h3>
                      <p className="text-xs text-[#A1A1AA] truncate">{currentSong.artist}</p>
                    </div>

                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={handleResumeWithCountdown}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] py-3.5 text-sm font-bold text-white shadow-lg hover:opacity-95 cursor-pointer"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        <span>Resume (3… 2… 1…)</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleRestartSong}
                        className="w-full rounded-xl border border-white/15 bg-[#11111B] py-3 text-sm font-semibold text-white hover:border-[#38BDF8] cursor-pointer"
                      >
                        Начать заново
                      </button>

                      {isHost && (
                        <button
                          type="button"
                          onClick={exitToPartyLobby}
                          className="w-full rounded-xl border border-white/10 bg-transparent py-3 text-sm font-medium text-[#A1A1AA] hover:text-white cursor-pointer"
                        >
                          Выбрать другую песню
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Elevated Word-by-Word Karaoke Lyrics Overlay */}
              {(currentSong.lyrics_reference || []).length > 0 && (
                <div className="pointer-events-none absolute bottom-28 sm:bottom-36 inset-x-4 sm:inset-x-10 z-20 flex justify-center">
                  <div className="max-w-5xl w-full rounded-2xl border border-white/10 bg-[#09090F]/82 px-6 py-4 text-center space-y-1.5 backdrop-blur-md shadow-2xl">
                    {activeLineIdx >= 0 ? (
                      <>
                        <div className="font-display text-2xl sm:text-4xl font-bold flex flex-wrap items-center justify-center gap-x-3">
                          {currentSong.lyrics_reference[activeLineIdx].words &&
                          currentSong.lyrics_reference[activeLineIdx].words!.length > 0 ? (
                            currentSong.lyrics_reference[activeLineIdx].words!.map((w, wi) => {
                              const isWordNow = localTime >= w.start && localTime <= w.end;
                              const isWordDone = localTime > w.end;
                              return (
                                <span
                                  key={wi}
                                  className={`transition-all duration-150 ${
                                    isWordNow
                                      ? "scale-110 bg-gradient-to-r from-[#38BDF8] via-[#A855F7] to-[#EC4899] bg-clip-text text-transparent underline decoration-[#38BDF8] decoration-2 underline-offset-4"
                                      : isWordDone
                                      ? "text-white"
                                      : "text-white/55"
                                  }`}
                                >
                                  {w.word}
                                </span>
                              );
                            })
                          ) : (
                            <span className="bg-gradient-to-r from-[#38BDF8] via-[#A855F7] to-[#EC4899] bg-clip-text text-transparent">
                              {currentSong.lyrics_reference[activeLineIdx].text}
                            </span>
                          )}
                        </div>
                        {currentSong.lyrics_reference[activeLineIdx + 1] && (
                          <p className="text-sm text-[#A1A1AA]">
                            {currentSong.lyrics_reference[activeLineIdx + 1].text}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-sm text-[#A1A1AA]">
                        {currentSong.lyrics_reference[0]?.text || "Приготовьтесь петь..."}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* PHASE 1: LOBBY (SUGGESTIONS & SONG SELECTION) */}
          {phase === "lobby" && (
            <div className="rounded-3xl border border-white/10 bg-[#11111B] p-8 text-center space-y-2">
              <Music2 className="mx-auto h-10 w-10 text-[#8B5CF6]" />
              <h2 className="font-display text-xl font-bold text-white">Выберите песню для пати</h2>
              <p className="text-sm text-[#A1A1AA]">
                {isHost
                  ? "Выберите трек из каталога, вставьте ссылку YouTube или примите предложение от слопера — затем все нажмут Ready."
                  : "Предложите песню ниже — когда Главный её выберет, появится экран готовности (Ready)."}
              </p>
            </div>
          )}

          {/* ON-SCREEN SUGGESTIONS & CATALOG (Available in lobby) */}
          {phase === "lobby" && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {/* Предложения от слоперов */}
              <div className="rounded-2xl border border-[#38BDF8]/25 bg-[#171724] p-5 space-y-4 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-white">
                    Предложения ({room?.suggestions.length || 0})
                  </h3>
                  <span className="text-[11px] text-[#38BDF8] whitespace-nowrap">На экране у всех</span>
                </div>

                {!room?.suggestions.length ? (
                  <p className="text-xs text-[#A1A1AA]">
                    Пока нет предложений. Слоперы могут предложить песню из каталога или по ссылке YouTube.
                  </p>
                ) : (
                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                    {room.suggestions.map((sug) => (
                      <div
                        key={sug.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#11111B] p-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-white">{sug.title}</p>
                          <p className="truncate text-[11px] text-[#A1A1AA]">
                            От: <span className="text-[#38BDF8]">{sug.suggested_by}</span> · {sug.artist}
                          </p>
                        </div>

                        {isHost && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => selectSuggestionAsHost(sug)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#22C55E] px-2.5 py-1.5 text-[11px] font-semibold text-[#09090F] hover:bg-[#16A34A] cursor-pointer"
                            >
                              <Play className="h-3 w-3 fill-current" />
                              <span>Принять</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                wsRef.current?.send(
                                  JSON.stringify({ type: "dismiss_suggestion", suggestion_id: sug.id })
                                )
                              }
                              aria-label="Отклонить предложение"
                              className="rounded-lg border border-white/10 p-1.5 text-[#A1A1AA] hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* YouTube Input */}
                <div className="pt-3 border-t border-white/10 space-y-2.5">
                  <p className="text-xs font-medium text-white flex items-center gap-1.5">
                    <Video className="h-3.5 w-3.5 text-[#EC4899] shrink-0" />
                    <span>{isHost ? "Выбрать или предложить YouTube" : "Предложить трек с YouTube"}</span>
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    <input
                      type="url"
                      value={ytInput}
                      onChange={(e) => setYtInput(e.target.value)}
                      placeholder="Вставьте ссылку на YouTube..."
                      className="w-full min-w-0 rounded-lg border border-white/10 bg-[#11111B] px-3 py-2 text-xs text-white placeholder:text-[#A1A1AA] focus:border-[#8B5CF6] focus:outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={ytTitleInput}
                        onChange={(e) => setYtTitleInput(e.target.value)}
                        placeholder="Название (необязательно)"
                        className="flex-1 min-w-0 rounded-lg border border-white/10 bg-[#11111B] px-3 py-2 text-xs text-white placeholder:text-[#A1A1AA] focus:border-[#8B5CF6] focus:outline-none"
                      />
                      {isHost ? (
                        <button
                          type="button"
                          onClick={() => handleYouTubeAction("launch")}
                          className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-[#22C55E] px-3.5 py-2 text-xs font-semibold text-[#09090F] hover:bg-[#16A34A] cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          <span>Выбрать</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleYouTubeAction("suggest")}
                          className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-[#8B5CF6] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#A855F7] cursor-pointer"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>Предложить</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* UltraStar .txt Import */}
                {isHost && (
                  <div className="pt-3 border-t border-white/10 space-y-2">
                    <p className="text-xs font-medium text-white">
                      Вставить UltraStar .txt (YouTube + плашки нот)
                    </p>
                    <textarea
                      rows={3}
                      value={usText}
                      onChange={(e) => setUsText(e.target.value)}
                      placeholder="#TITLE:...&#10;#BPM:120&#10;#VIDEO:v=...&#10;: 0 4 0 Word"
                      className="w-full min-w-0 rounded-lg border border-white/10 bg-[#11111B] px-3 py-2 font-mono text-[11px] text-white placeholder:text-[#A1A1AA]/60 focus:border-[#8B5CF6] focus:outline-none"
                    />
                    {usError && <p className="text-[11px] text-red-400">{usError}</p>}
                    <button
                      type="button"
                      onClick={handleUltraStarLaunch}
                      className="w-full rounded-lg bg-[#38BDF8] py-2 text-xs font-semibold text-[#09090F] hover:bg-[#0EA5E9] cursor-pointer"
                    >
                      Запустить UltraStar трек
                    </button>
                  </div>
                )}
              </div>

              {/* Каталог */}
              <div className="rounded-2xl border border-white/10 bg-[#171724] p-5 space-y-4 min-w-0">
                <h3 className="font-display text-base font-bold text-white">
                  {isHost ? "Каталог (выберите песню)" : "Каталог (предложить главному)"}
                </h3>
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {catalog.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-[#11111B] p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{s.title}</p>
                        <p className="truncate text-xs text-[#A1A1AA]">
                          {s.artist} · {s.genre}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isHost ? (
                          <button
                            type="button"
                            onClick={() => selectSongAsHost(s)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#8B5CF6] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#A855F7] cursor-pointer"
                          >
                            <Play className="h-3 w-3 fill-current" />
                            <span>Выбрать</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => suggestCatalogSong(s)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-1.5 text-[11px] font-medium text-white hover:border-[#38BDF8] cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Предложить</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT / TOP-RIGHT LIVE SCOREBOARD */}
        <aside className="lg:col-span-4 lg:sticky lg:top-20 rounded-2xl border border-[#8B5CF6]/40 bg-[#11111B]/95 p-4 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Trophy className="h-4 w-4 text-[#A855F7]" />
              <span>Баллы в реальном времени</span>
            </div>
            <span className="font-mono text-xs text-[#38BDF8]">{totalCount} / 8</span>
          </div>

          <div className="space-y-2.5">
            {(room?.participants || []).map((p, idx) => {
              const isLeader = idx === 0 && p.score > 0;
              const isMe = p.id === auth.participant_id;
              return (
                <div
                  key={p.id}
                  className={`rounded-xl px-3 py-2.5 border transition-colors ${
                    isLeader
                      ? "border-[#22C55E]/40 bg-[#22C55E]/10"
                      : isMe
                      ? "border-[#8B5CF6]/40 bg-[#8B5CF6]/10"
                      : "border-white/5 bg-[#171724]/80"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono font-bold text-[#A1A1AA] w-5">#{idx + 1}</span>
                      {isLeader && <Crown className="h-3.5 w-3.5 text-amber-400 shrink-0" />}
                      <span className="truncate font-semibold text-white">
                        {p.nickname}
                        {isMe ? " (вы)" : ""}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-bold shrink-0 ${
                          p.is_host ? "bg-amber-500/20 text-amber-300" : "bg-white/10 text-[#A1A1AA]"
                        }`}
                      >
                        {p.is_host ? "ГЛАВНЫЙ" : "СЛОПЕР"}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-[#22C55E] shrink-0">{p.score}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full bg-gradient-to-r from-[#8B5CF6] to-[#22C55E] transition-all duration-300"
                        style={{ width: `${Math.min(100, p.score)}%` }}
                      />
                    </div>
                    <span className="font-mono text-[10px] text-[#38BDF8] w-8 text-right">{p.pitch_note}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
}
