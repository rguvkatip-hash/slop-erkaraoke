"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Trophy, Swords, Play, Plus } from "lucide-react";
import { FluidTabs } from "@/components/ui/MotionPrimitives";
import { createChallenge, fetchChallenges, fetchLeaderboard, fetchSongs } from "@/lib/api";
import { Song } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";

export default function LeaderboardPage() {
  const { user } = useAuth();
  const [period, setPeriod] = useState<"all" | "week" | "month">("all");
  const [leaders, setLeaders] = useState<Array<{
    rank: number;
    id: string;
    username: string;
    best_score: number;
    songs_count: number;
    avg_score: number;
  }>>([]);
  const [topPerfs, setTopPerfs] = useState<Array<{
    id: string;
    final_score: number;
    username: string;
    song_title: string;
    song_artist: string;
  }>>([]);
  const [challenges, setChallenges] = useState<Array<{
    id: string;
    creator_name: string;
    song_id: string;
    song_title: string;
    title: string;
    target_score: number;
  }>>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  const [chTitle, setChTitle] = useState("");
  const [chSongId, setChSongId] = useState("demo-neon-pulse");
  const [chTarget, setChTarget] = useState(80);

  const loadAll = async (p: "all" | "week" | "month") => {
    try {
      const [lb, ch, sg] = await Promise.all([
        fetchLeaderboard(p),
        fetchChallenges(),
        fetchSongs(),
      ]);
      setLeaders(lb.leaders);
      setTopPerfs(lb.top_performances);
      setChallenges(ch.challenges);
      setSongs(sg);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadAll(period);
  }, [period]);

  const handleCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !chTitle.trim()) return;
    await createChallenge(chSongId, chTitle.trim(), chTarget);
    setChTitle("");
    await loadAll(period);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#EC4899]">Сообщество</p>
          <h1 className="font-display text-3xl font-bold text-white mt-1">Рейтинг и дружеские соревнования</h1>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            В рейтинг попадают только исполнения, которые пользователи добровольно сделали публичными.
          </p>
        </div>

        <FluidTabs
          layoutId="leaderboard-period"
          active={period}
          onChange={setPeriod}
          tabs={[
            { id: "all", label: "Общий" },
            { id: "week", label: "За неделю" },
            { id: "month", label: "За месяц" },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Leaders Table */}
        <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#171724] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-[#A855F7]" />
            <h2 className="font-display text-lg font-semibold text-white">Лидеры вокала</h2>
          </div>

          {leaders.length === 0 ? (
            <p className="text-sm text-[#A1A1AA] py-4">
              За выбранный период пока нет публичных результатов. Станьте первым!
            </p>
          ) : (
            <div className="space-y-2.5">
              {leaders.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between rounded-xl border border-white/5 bg-[#11111B] px-4 py-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm font-bold text-[#38BDF8] w-6">#{l.rank}</span>
                    <div>
                      <p className="font-display text-sm font-semibold text-white">{l.username}</p>
                      <p className="text-xs text-[#A1A1AA]">{l.songs_count} песен · ср. {l.avg_score}</p>
                    </div>
                  </div>
                  <span className="font-mono text-base font-bold text-[#22C55E]">{l.best_score} / 100</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Performances */}
        <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#171724] p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-white">Лучшие исполнения</h2>
          {topPerfs.length === 0 ? (
            <p className="text-sm text-[#A1A1AA]">Пока нет опубликованных исполнений.</p>
          ) : (
            <div className="space-y-2.5">
              {topPerfs.map((p) => (
                <div key={p.id} className="rounded-xl border border-white/5 bg-[#11111B] p-3.5 flex items-center justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{p.song_title}</p>
                    <p className="truncate text-xs text-[#A1A1AA]">{p.username} · {p.song_artist}</p>
                  </div>
                  <span className="font-mono text-sm font-bold text-[#A855F7] shrink-0">{p.final_score}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Friendly Challenges */}
      <div className="rounded-2xl border border-white/10 bg-[#171724] p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Swords className="h-5 w-5 text-[#38BDF8]" />
          <h2 className="font-display text-lg font-semibold text-white">Дружеские соревнования</h2>
        </div>

        {user && (
          <form onSubmit={handleCreateChallenge} className="grid grid-cols-1 gap-3 sm:grid-cols-4 bg-[#11111B] p-4 rounded-xl border border-white/5">
            <input
              type="text"
              required
              value={chTitle}
              onChange={(e) => setChTitle(e.target.value)}
              placeholder="Название челленджа..."
              className="rounded-lg border border-white/10 bg-[#171724] px-3 py-2 text-sm text-white focus:outline-none"
            />
            <select
              value={chSongId}
              onChange={(e) => setChSongId(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#171724] px-3 py-2 text-sm text-white focus:outline-none"
            >
              {songs.map((s) => (
                <option key={s.id} value={s.id}>{s.title}</option>
              ))}
            </select>
            <input
              type="number"
              min={10}
              max={100}
              value={chTarget}
              onChange={(e) => setChTarget(Number(e.target.value))}
              className="rounded-lg border border-white/10 bg-[#171724] px-3 py-2 text-sm text-white focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#8B5CF6] px-4 py-2 text-sm font-semibold text-white hover:bg-[#A855F7] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Создать</span>
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {challenges.length === 0 ? (
            <p className="text-sm text-[#A1A1AA]">
              Активных соревнований пока нет. {user ? "Создайте первый челлендж выше!" : "Войдите в профиль, чтобы создать челлендж."}
            </p>
          ) : (
            challenges.map((c) => (
              <div key={c.id} className="rounded-xl border border-white/10 bg-[#11111B] p-4 flex flex-col justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">{c.title}</h3>
                  <p className="text-xs text-[#A1A1AA] mt-1">{c.song_title} · Создал: {c.creator_name}</p>
                  <p className="text-xs text-[#22C55E] mt-1 font-mono">Цель: {c.target_score}+ баллов</p>
                </div>
                <Link
                  href={`/player/${c.song_id}`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#8B5CF6]/20 py-2 text-xs font-semibold text-[#A855F7] hover:bg-[#8B5CF6] hover:text-white transition-colors"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Принять вызов</span>
                </Link>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
