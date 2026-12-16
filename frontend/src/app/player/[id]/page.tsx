"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Play,
  Pause,
  Square,
  Mic,
  MicOff,
  Volume2,
  Maximize2,
  Minimize2,
  Repeat,
  Sparkles,
  AlertTriangle,
  Sliders,
  Music2,
} from "lucide-react";
import { API_BASE, analyzeVocalFrames, fetchSongById } from "@/lib/api";
import { Song, VocalFrame } from "@/lib/types";
import { computeRms, DemoSynthPlayer, detectPitchYin, hzToNoteName } from "@/lib/yin";
import { AiLoadingState } from "@/components/ui/MotionPrimitives";
import PitchLaneCanvas from "@/components/PitchLaneCanvas";

type EngineStatus =
  | "Ожидание исполнения"
  | "Микрофон подключён"
  | "Синхронизация"
  | "Анализ голоса"
  | "Результат готов";

export default function KaraokePlayerPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const songId = params.id;

  const [song, setSong] = useState<Song | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(40);
  const [volume, setVolume] = useState(0.8);
  const [semitoneShift, setSemitoneShift] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [repeat, setRepeat] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Mic & Vocal Analysis state
  const [micEnabled, setMicEnabled] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [liveRms, setLiveRms] = useState(0);
  const [liveHz, setLiveHz] = useState<number | null>(null);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);
  const [micSampleRate, setMicSampleRate] = useState(48000);
  const [status, setStatus] = useState<EngineStatus>("Ожидание исполнения");
  const [analyzing, setAnalyzing] = useState(false);

  // Refs
  const containerRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const synthRef = useRef<DemoSynthPlayer | null>(null);
  const lastPlayedNoteIdxRef = useRef<number>(-1);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const framesRef = useRef<VocalFrame[]>([]);
  const activeLineRef = useRef<HTMLDivElement>(null);
  const currentTimeRef = useRef(0);

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  // Load song
  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      if (songId.startsWith("yt-")) {
        const ytId = songId.slice(3);
        const ytTitle = searchParams.get("title") || `YouTube (${ytId})`;
        const ytArtist = searchParams.get("artist") || "YouTube IFrame Embed";
        setSong({
          id: songId,
          title: ytTitle,
          artist: ytArtist,
          cover_url: "linear-gradient(135deg, #EF4444 0%, #8B5CF6 100%)",
          duration: 180,
          genre: "YouTube",
          language: "ru",
          source_type: "youtube",
          youtube_id: ytId,
          lyrics_reference: [],
          reference_melody: [],
          has_word_sync: false,
          is_demo: false,
          plays_count: 0,
          created_at: new Date().toISOString(),
        });
        setDuration(180);
        setLoading(false);
        return;
      }

      try {
        const s = await fetchSongById(songId);
        if (!active) return;
        setSong(s);
        setDuration(s.duration || 40);
        // Save to recent list
        try {
          const rec = JSON.parse(localStorage.getItem("ai_karaoke_recent") || "[]");
          const next = [s.id, ...(Array.isArray(rec) ? rec.filter((x: string) => x !== s.id) : [])].slice(0, 12);
          localStorage.setItem("ai_karaoke_recent", JSON.stringify(next));
        } catch {
          // ignore
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Песня не найдена");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [songId, searchParams]);

  // Enumerate microphones
  const refreshDevices = useCallback(async () => {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const inputs = list.filter((d) => d.kind === "audioinput");
      setDevices(inputs);
      if (inputs.length > 0 && !selectedDeviceId) {
        setSelectedDeviceId(inputs[0].deviceId);
      }
    } catch {
      // ignore
    }
  }, [selectedDeviceId]);

  useEffect(() => {
    if (typeof navigator !== "undefined" && navigator.mediaDevices) {
      void refreshDevices();
    }
  }, [refreshDevices]);

  // Toggle Microphone with explicit user consent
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
      setLiveRms(0);
      setLiveHz(null);
      setStatus("Ожидание исполнения");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: selectedDeviceId ? { deviceId: { exact: selectedDeviceId } } : true,
      });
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
      setStatus("Микрофон подключён");
      await refreshDevices();
    } catch {
      setMicError("Не удалось получить доступ к микрофону. Проверьте разрешения браузера.");
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      void micCtxRef.current?.close().catch(() => {});
      synthRef.current?.stopAll();
    };
  }, []);

  // Real-time Microphone Sampling + YIN Pitch Detection + Canvas Waveform
  useEffect(() => {
    let raf = 0;
    let lastSampleTime = 0;
    const timeBuf = new Float32Array(2048);

    const tick = (nowMs: number) => {
      const canvas = canvasRef.current;
      const ctx2d = canvas?.getContext("2d");

      if (analyserRef.current && micCtxRef.current) {
        analyserRef.current.getFloatTimeDomainData(timeBuf);
        const rms = computeRms(timeBuf);
        setLiveRms(rms);

        if (nowMs - lastSampleTime >= 75) {
          lastSampleTime = nowMs;
          let f0: number | null = null;
          let confidence = 0;
          if (rms > 0.015) {
            const res = detectPitchYin(timeBuf, micCtxRef.current.sampleRate);
            f0 = res.f0;
            confidence = res.confidence;
          }
          setLiveHz(f0);

          if (isPlaying) {
            setStatus(rms > 0.015 ? "Анализ голоса" : "Синхронизация");
            framesRef.current.push({
              time: Math.round(currentTimeRef.current * 100) / 100,
              rms: Math.round(rms * 10000) / 10000,
              f0,
              confidence,
            });
          }
        }

        // Draw live waveform
        if (canvas && ctx2d) {
          const w = canvas.width;
          const h = canvas.height;
          ctx2d.clearRect(0, 0, w, h);
          ctx2d.beginPath();
          ctx2d.strokeStyle = rms > 0.015 ? "#38BDF8" : "#8B5CF6";
          ctx2d.lineWidth = 2.2;
          const step = Math.max(1, Math.floor(timeBuf.length / w));
          for (let x = 0; x < w; x++) {
            const sample = timeBuf[x * step] || 0;
            const y = h / 2 + sample * (h * 0.44);
            if (x === 0) ctx2d.moveTo(x, y);
            else ctx2d.lineTo(x, y);
          }
          ctx2d.stroke();
        }
      } else if (canvas && ctx2d) {
        const w = canvas.width;
        const h = canvas.height;
        ctx2d.clearRect(0, 0, w, h);
        ctx2d.beginPath();
        ctx2d.strokeStyle = "rgba(161, 161, 170, 0.25)";
        ctx2d.lineWidth = 1.5;
        ctx2d.moveTo(0, h / 2);
        ctx2d.lineTo(w, h / 2);
        ctx2d.stroke();
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying]);

  // Finish & Analyze handler
  const handleFinishAndAnalyze = useCallback(async () => {
    if (!song) return;
    setIsPlaying(false);
    synthRef.current?.stopAll();
    audioRef.current?.pause();
    setAnalyzing(true);
    setStatus("Анализ голоса");

    try {
      const analysis = await analyzeVocalFrames({
        song_id: song.id,
        frames: framesRef.current,
        reference_melody: song.reference_melody,
      });
      setStatus("Результат готов");
      sessionStorage.setItem(
        "ai_karaoke_last_result",
        JSON.stringify({ song, analysis, framesCount: framesRef.current.length })
      );
      router.push("/results");
    } catch {
      setAnalyzing(false);
      setError("Не удалось подключиться к Vocal Analysis Engine (FastAPI). Убедитесь, что backend запущен на порту 8000.");
    }
  }, [song, router]);

  // Playback Timer for Demo Synth + Uploaded Audio sync
  useEffect(() => {
    if (!isPlaying || !song) return;

    if (song.source_type === "upload" && audioRef.current) {
      audioRef.current.volume = volume;
      audioRef.current.playbackRate = playbackSpeed;
      void audioRef.current.play().catch(() => {});
      return;
    }

    if (song.source_type === "catalog_synth") {
      if (!synthRef.current) synthRef.current = new DemoSynthPlayer();
      synthRef.current.ensureContext();
      synthRef.current.setVolume(volume);

      const interval = setInterval(() => {
        setCurrentTime((prev) => {
          const next = prev + 0.1 * playbackSpeed;
          // Trigger guide melody notes
          const melody = song.reference_melody || [];
          const noteIdx = melody.findIndex((n) => next >= n.start && next <= n.end);
          if (noteIdx !== -1 && noteIdx !== lastPlayedNoteIdxRef.current) {
            lastPlayedNoteIdxRef.current = noteIdx;
            const n = melody[noteIdx];
            synthRef.current?.playNote(n.midi, (n.end - n.start) / playbackSpeed, semitoneShift);
          }

          if (next >= duration) {
            if (repeat) {
              lastPlayedNoteIdxRef.current = -1;
              return 0;
            }
            clearInterval(interval);
            void handleFinishAndAnalyze();
            return duration;
          }
          return next;
        });
      }, 100);

      return () => {
        clearInterval(interval);
        synthRef.current?.stopAll();
      };
    }
  }, [isPlaying, song, volume, playbackSpeed, semitoneShift, duration, repeat, handleFinishAndAnalyze]);

  // Auto-scroll active lyric line
  const activeLineIdx = useMemo(() => {
    if (!song?.lyrics_reference?.length) return -1;
    return song.lyrics_reference.findIndex((l) => currentTime >= l.start && currentTime <= l.end);
  }, [song, currentTime]);

  useEffect(() => {
    if (activeLineRef.current) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      activeLineRef.current.scrollIntoView({
        behavior: reduced ? "auto" : "smooth",
        block: "center",
      });
    }
  }, [activeLineIdx]);

  const handlePlayPause = () => {
    if (!isPlaying && currentTime === 0) {
      framesRef.current = [];
      lastPlayedNoteIdxRef.current = -1;
    }
    if (isPlaying && audioRef.current) {
      audioRef.current.pause();
    }
    setIsPlaying((p) => !p);
  };

  const handleStop = () => {
    setIsPlaying(false);
    setCurrentTime(0);
    lastPlayedNoteIdxRef.current = -1;
    synthRef.current?.stopAll();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16">
        <AiLoadingState label="Загружаем караоке-студию..." />
      </div>
    );
  }

  if (error || !song) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center space-y-4">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-400" />
        <h1 className="font-display text-2xl font-bold text-white">{error || "Трек не найден"}</h1>
        <Link href="/catalog" className="inline-block rounded-xl bg-[#8B5CF6] px-5 py-2.5 text-sm font-semibold text-white">
          Вернуться в каталог
        </Link>
      </div>
    );
  }

  if (analyzing) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <AiLoadingState label="AI анализирует ваше исполнение..." />
      </div>
    );
  }

  const hasRefMelody = (song.reference_melody?.length || 0) > 0;

  return (
    <div ref={containerRef} className="min-h-[calc(100vh-4rem)] bg-[#09090F] py-6 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#171724] p-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <Link
              href="/catalog"
              aria-label="Выйти из плеера"
              className="rounded-xl border border-white/10 bg-[#11111B] p-2.5 text-[#A1A1AA] hover:text-white transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div
              className="h-12 w-12 shrink-0 rounded-xl flex items-center justify-center text-white"
              style={{ background: song.cover_url }}
            >
              <Music2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate font-display text-base sm:text-lg font-bold text-white">{song.title}</h1>
              <p className="truncate text-xs sm:text-sm text-[#A1A1AA]">{song.artist}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                micEnabled
                  ? "border-[#22C55E]/30 bg-[#22C55E]/10 text-[#22C55E]"
                  : "border-white/10 bg-[#11111B] text-[#A1A1AA]"
              }`}
            >
              {micEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
              <span>{status}</span>
            </span>

            <span
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                hasRefMelody
                  ? "border-[#38BDF8]/30 bg-[#38BDF8]/10 text-[#38BDF8]"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-300"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{hasRefMelody ? "Эталон мелодии активен" : "Без эталона нот (оценка ритма/динамики)"}</span>
            </span>
          </div>
        </div>

        {micError && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {micError}
          </div>
        )}

        {/* Uploaded Audio Element */}
        {song.source_type === "upload" && song.reference_audio && (
          <audio
            ref={audioRef}
            src={`${API_BASE}${song.reference_audio}`}
            loop={repeat}
            onLoadedMetadata={(e) => {
              const d = (e.currentTarget as HTMLAudioElement).duration;
              if (Number.isFinite(d) && d > 0) setDuration(Math.round(d));
            }}
            onTimeUpdate={(e) => setCurrentTime((e.currentTarget as HTMLAudioElement).currentTime)}
            onEnded={() => {
              if (!repeat) void handleFinishAndAnalyze();
            }}
          />
        )}

        {/* YouTube IFrame Player */}
        {song.source_type === "youtube" && song.youtube_id && (
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-black aspect-video max-h-[380px] w-full">
            <iframe
              className="h-full w-full"
              src={`https://www.youtube.com/embed/${song.youtube_id}?enablejsapi=1`}
              title={song.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        )}

        {/* AllKaraoke Pitch Lane (Note Bars + Live Voice Dot) */}
        <PitchLaneCanvas
          currentTime={currentTime}
          liveHz={liveHz}
          analyser={analyserNode}
          micSampleRate={micSampleRate}
          micEnabled={micEnabled}
          referenceMelody={song.reference_melody || []}
          isPlaying={isPlaying}
        />

        {/* Central Lyrics Area */}
        <div className="rounded-3xl border border-white/10 bg-[#11111B]/90 p-6 sm:p-10 min-h-[300px] max-h-[380px] overflow-y-auto flex flex-col items-center justify-start space-y-5 text-center">
          {song.lyrics_reference && song.lyrics_reference.length > 0 ? (
            song.lyrics_reference.map((line, idx) => {
              const isCurrent = idx === activeLineIdx;
              const isPassed = currentTime > line.end;
              return (
                <div
                  key={idx}
                  ref={isCurrent ? activeLineRef : undefined}
                  className={`transition-all duration-300 font-display leading-snug ${
                    isCurrent
                      ? "text-2xl sm:text-3xl font-bold scale-[1.02]"
                      : isPassed
                      ? "text-lg sm:text-xl text-white/30"
                      : "text-lg sm:text-xl text-[#A1A1AA]"
                  }`}
                >
                  {isCurrent && song.has_word_sync && line.words ? (
                    <span className="flex flex-wrap justify-center gap-x-2">
                      {line.words.map((w, wi) => {
                        const wordActive = currentTime >= w.start && currentTime <= w.end;
                        const wordDone = currentTime > w.end;
                        return (
                          <span
                            key={wi}
                            className={
                              wordActive
                                ? "bg-gradient-to-r from-[#38BDF8] via-[#A855F7] to-[#EC4899] bg-clip-text text-transparent"
                                : wordDone
                                ? "text-white"
                                : "text-white/65"
                            }
                          >
                            {w.word}
                          </span>
                        );
                      })}
                    </span>
                  ) : (
                    <span
                      className={
                        isCurrent
                          ? "bg-gradient-to-r from-[#38BDF8] via-[#A855F7] to-[#EC4899] bg-clip-text text-transparent"
                          : ""
                      }
                    >
                      {line.text}
                    </span>
                  )}
                </div>
              );
            })
          ) : (
            <div className="my-auto space-y-2 text-sm text-[#A1A1AA]">
              <p className="font-display text-base font-semibold text-white">Синхронизированный текст отсутствует</p>
              <p>Пойте свободно под музыку — AI оценит устойчивость нот, ритм и динамику вашего вокала.</p>
            </div>
          )}
        </div>

        {/* Live Voice Visualizer & Pitch Telemetry */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-8 rounded-2xl border border-white/10 bg-[#171724] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
              <span>Живая звуковая волна микрофона</span>
              <span className="font-mono text-[#38BDF8]">
                {micEnabled
                  ? `Уровень: ${Math.round(Math.min(100, liveRms * 400))}%`
                  : "Микрофон выключен"}
              </span>
            </div>
            <canvas ref={canvasRef} width={720} height={88} className="w-full h-22 rounded-xl bg-[#09090F]" />
          </div>

          <div className="lg:col-span-4 rounded-2xl border border-white/10 bg-[#171724] p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#A1A1AA]">Определённая нота (YIN)</span>
              <span className="font-mono text-lg font-bold text-[#A855F7]">
                {liveHz ? `${hzToNoteName(liveHz)} (${liveHz} Hz)` : "—"}
              </span>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-[#A1A1AA]">
                <span>Громкость входа</span>
                <span>{Math.round(Math.min(100, liveRms * 400))}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-gradient-to-r from-[#22C55E] via-[#38BDF8] to-[#EC4899] transition-all duration-75"
                  style={{ width: `${Math.min(100, liveRms * 400)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Control Panel */}
        <div className="rounded-2xl border border-white/10 bg-[#171724] p-5 space-y-5">
          {/* Seek Bar */}
          {song.source_type !== "youtube" && (
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs text-[#A1A1AA] w-11">
                {Math.floor(currentTime / 60)}:{Math.floor(currentTime % 60).toString().padStart(2, "0")}
              </span>
              <input
                type="range"
                min={0}
                max={duration}
                step={0.5}
                value={currentTime}
                onChange={(e) => {
                  const t = Number(e.target.value);
                  setCurrentTime(t);
                  if (audioRef.current) audioRef.current.currentTime = t;
                }}
                aria-label="Перемотка"
                className="flex-1 accent-[#8B5CF6] cursor-pointer"
              />
              <span className="font-mono text-xs text-[#A1A1AA] w-11 text-right">
                {Math.floor(duration / 60)}:{Math.floor(duration % 60).toString().padStart(2, "0")}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            {/* Transport */}
            <div className="flex items-center gap-2.5">
              {song.source_type !== "youtube" && (
                <>
                  <button
                    type="button"
                    onClick={handlePlayPause}
                    aria-label={isPlaying ? "Пауза" : "Воспроизвести"}
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white shadow-lg cursor-pointer"
                  >
                    {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 fill-current translate-x-0.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleStop}
                    aria-label="Стоп"
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#11111B] text-white hover:bg-white/5 cursor-pointer"
                  >
                    <Square className="h-4 w-4" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => void toggleMic()}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                  micEnabled
                    ? "bg-[#22C55E]/20 text-[#22C55E] border border-[#22C55E]/40"
                    : "bg-[#11111B] text-white border border-white/15 hover:border-[#8B5CF6]"
                }`}
              >
                {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                <span>{micEnabled ? "Микрофон вкл." : "Включить микрофон"}</span>
              </button>

              {devices.length > 0 && (
                <select
                  value={selectedDeviceId}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                  aria-label="Устройство ввода"
                  className="hidden sm:block max-w-[180px] rounded-xl border border-white/10 bg-[#11111B] px-3 py-2.5 text-xs text-white focus:outline-none"
                >
                  {devices.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `Микрофон ${i + 1}`}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Audio Adjustments */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#11111B] px-3 py-2">
                <Volume2 className="h-4 w-4 text-[#A1A1AA]" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  aria-label="Громкость"
                  className="w-20 accent-[#38BDF8] cursor-pointer"
                />
              </div>

              <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#11111B] px-3 py-2 text-xs">
                <Sliders className="h-3.5 w-3.5 text-[#A855F7]" />
                <span className="text-[#A1A1AA]">Тон:</span>
                <button
                  type="button"
                  onClick={() => setSemitoneShift((s) => Math.max(-6, s - 1))}
                  className="px-1.5 text-white hover:text-[#A855F7] cursor-pointer"
                >
                  −
                </button>
                <span className="font-mono w-6 text-center text-white">
                  {semitoneShift > 0 ? `+${semitoneShift}` : semitoneShift}
                </span>
                <button
                  type="button"
                  onClick={() => setSemitoneShift((s) => Math.min(6, s + 1))}
                  className="px-1.5 text-white hover:text-[#A855F7] cursor-pointer"
                >
                  +
                </button>
              </div>

              <select
                value={playbackSpeed}
                onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                aria-label="Скорость воспроизведения"
                className="rounded-xl border border-white/10 bg-[#11111B] px-3 py-2 text-xs text-white focus:outline-none cursor-pointer"
              >
                <option value={0.75}>0.75x</option>
                <option value={0.85}>0.85x</option>
                <option value={1}>1.0x</option>
                <option value={1.15}>1.15x</option>
                <option value={1.25}>1.25x</option>
              </select>

              <button
                type="button"
                onClick={() => setRepeat(!repeat)}
                aria-label="Повтор"
                className={`rounded-xl border p-2.5 cursor-pointer ${
                  repeat ? "border-[#8B5CF6] bg-[#8B5CF6]/20 text-[#A855F7]" : "border-white/10 bg-[#11111B] text-[#A1A1AA]"
                }`}
              >
                <Repeat className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label="Полноэкранный режим"
                className="rounded-xl border border-white/10 bg-[#11111B] p-2.5 text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => void handleFinishAndAnalyze()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#22C55E] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#09090F] hover:bg-[#16A34A] transition-colors cursor-pointer"
              >
                <Sparkles className="h-4 w-4" />
                <span>Завершить и оценить</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
