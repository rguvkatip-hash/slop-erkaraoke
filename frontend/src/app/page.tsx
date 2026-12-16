"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Mic2,
  Upload,
  Play,
  Sliders,
  BarChart3,
  Award,
  Sparkles,
  Clock,
  ShieldCheck,
  Music2,
  ArrowRight,
  Trophy,
} from "lucide-react";
import HeroStage from "@/components/HeroStage";
import { GlowingCard, NowPlayingWidget } from "@/components/ui/MotionPrimitives";
import { fetchMe, fetchSongs } from "@/lib/api";
import { Song } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function HomePage() {
  const { user } = useAuth();
  const [popularSongs, setPopularSongs] = useState<Song[]>([]);
  const [recentSongs, setRecentSongs] = useState<Song[]>([]);
  const [myPerfs, setMyPerfs] = useState<Array<Record<string, unknown>>>([]);
  const [loadingSongs, setLoadingSongs] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [pop, rec] = await Promise.all([
          fetchSongs({ sort: "popular" }),
          fetchSongs({ sort: "newest" }),
        ]);
        if (!active) return;
        setPopularSongs(pop.slice(0, 3));
        setRecentSongs(rec.slice(0, 3));
      } catch {
        // Backend offline fallback: keep empty with honest notice
      } finally {
        if (active) setLoadingSongs(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setMyPerfs([]);
      return;
    }
    fetchMe()
      .then((res) => setMyPerfs(res.performances.slice(0, 3)))
      .catch(() => setMyPerfs([]));
  }, [user]);

  return (
    <div className="bg-[#09090F]">
      {/* 1. Hero Block */}
      <HeroStage />

      {/* 2. Блок быстрого старта */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#38BDF8]">Быстрый старт</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
              Три шага до твоего вокального балла
            </h2>
          </div>
          <Link
            href="/upload"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#A855F7] hover:text-white transition-colors"
          >
            <span>Перейти к выбору источника</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <GlowingCard accent="purple">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#8B5CF6]/20 text-[#A855F7] border border-[#8B5CF6]/30">
                <Music2 className="h-5 w-5" />
              </div>
              <div className="space-y-1.5">
                <span className="text-xs font-mono text-[#A1A1AA]">ШАГ 01</span>
                <h3 className="font-display text-lg font-semibold text-white">Выбери или загрузи трек</h3>
                <p className="text-sm text-[#A1A1AA] leading-relaxed">
                  Открой песню из каталога, загрузи собственный MP3/WAV/M4A или подключи YouTube Embed.
                </p>
              </div>
            </div>
          </GlowingCard>

          <GlowingCard accent="cyan">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/30">
                <Mic2 className="h-5 w-5" />
              </div>
              <div className="space-y-1.5">
                <span className="text-xs font-mono text-[#A1A1AA]">ШАГ 02</span>
                <h3 className="font-display text-lg font-semibold text-white">Подключи микрофон</h3>
                <p className="text-sm text-[#A1A1AA] leading-relaxed">
                  Выбери устройство ввода, проверь уровень сигнала и настрой тональность под свой голос.
                </p>
              </div>
            </div>
          </GlowingCard>

          <GlowingCard accent="pink">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EC4899]/20 text-[#EC4899] border border-[#EC4899]/30">
                <BarChart3 className="h-5 w-5" />
              </div>
              <div className="space-y-1.5">
                <span className="text-xs font-mono text-[#A1A1AA]">ШАГ 03</span>
                <h3 className="font-display text-lg font-semibold text-white">Получи разбор AI</h3>
                <p className="text-sm text-[#A1A1AA] leading-relaxed">
                  Алгоритм YIN оценит попадание в ноты, ритм, устойчивость, полноту и динамику от 0 до 100.
                </p>
              </div>
            </div>
          </GlowingCard>
        </div>
      </section>

      {/* 3. Недавно добавленные и 4. Популярные композиции */}
      <section className="border-y border-white/10 bg-[#11111B]/60 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-14">
          {/* Недавно добавленные */}
          <div>
            <div className="flex items-center justify-between mb-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#A855F7]">Свежие треки</p>
                <h2 className="font-display text-2xl font-bold text-white mt-1">Недавно добавленные песни</h2>
              </div>
              <Link href="/catalog" className="text-sm font-medium text-[#38BDF8] hover:underline">
                Весь каталог →
              </Link>
            </div>

            {loadingSongs ? (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-44 rounded-2xl border border-white/5 bg-[#171724] animate-pulse" />
                ))}
              </div>
            ) : recentSongs.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#171724] p-6 text-sm text-[#A1A1AA]">
                Сервер каталога не запущен или треки ещё не добавлены. Запустите backend или загрузите свой файл на странице загрузки.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                {recentSongs.map((song) => (
                  <motion.div
                    key={song.id}
                    initial={{ opacity: 0, y: 12 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.35 }}
                    className="rounded-2xl border border-white/10 bg-[#171724] p-5 flex flex-col justify-between gap-4 hover:border-[#8B5CF6]/50 transition-colors"
                  >
                    <div className="flex items-center gap-4">
                      <div
                        className="h-14 w-14 shrink-0 rounded-xl flex items-center justify-center text-white shadow-lg"
                        style={{ background: song.cover_url }}
                      >
                        <Music2 className="h-6 w-6" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="truncate font-display text-base font-semibold text-white">{song.title}</h3>
                        </div>
                        <p className="truncate text-sm text-[#A1A1AA]">{song.artist}</p>
                        <div className="mt-1 flex items-center gap-2 text-xs text-[#A1A1AA]">
                          <span className="rounded-md bg-white/5 px-2 py-0.5">{song.genre}</span>
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatDuration(song.duration)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-white/5">
                      <span className="text-[11px] text-[#A1A1AA]">
                        {song.is_demo ? "Демо-синтез + эталон нот" : "Пользовательский трек"}
                      </span>
                      <Link
                        href={`/player/${song.id}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#8B5CF6]/20 px-3 py-1.5 text-xs font-semibold text-[#A855F7] hover:bg-[#8B5CF6] hover:text-white transition-colors"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>Петь</span>
                      </Link>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>

          {/* Популярные композиции */}
          <div>
            <div className="flex items-center justify-between mb-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#EC4899]">Выбор вокалистов</p>
                <h2 className="font-display text-2xl font-bold text-white mt-1">Популярные композиции</h2>
              </div>
              <Link href="/catalog?sort=popular" className="text-sm font-medium text-[#38BDF8] hover:underline">
                Смотреть все →
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {popularSongs.map((song, idx) => (
                <Link key={song.id} href={`/player/${song.id}`} className="block group">
                  <NowPlayingWidget
                    title={`${idx + 1}. ${song.title}`}
                    artist={`${song.artist} · ${song.plays_count} исполнений`}
                    active={idx === 0}
                  />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 5. Мои последние исполнения */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex items-center justify-between mb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#22C55E]">Личная статистика</p>
            <h2 className="font-display text-2xl font-bold text-white mt-1">Мои последние исполнения</h2>
          </div>
          <Link href="/profile" className="text-sm font-medium text-[#A855F7] hover:underline">
            Открыть кабинет →
          </Link>
        </div>

        {user && myPerfs.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {myPerfs.map((p) => (
              <div key={String(p.id)} className="rounded-2xl border border-white/10 bg-[#171724] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-semibold text-white truncate">{String(p.song_title)}</h3>
                  <span className="rounded-lg bg-[#22C55E]/15 px-2.5 py-1 font-mono text-sm font-bold text-[#22C55E]">
                    {String(p.final_score)} / 100
                  </span>
                </div>
                <p className="text-xs text-[#A1A1AA]">{String(p.song_artist)}</p>
                <div className="grid grid-cols-3 gap-2 text-xs text-[#A1A1AA] pt-2 border-t border-white/5">
                  <span>Ноты: {p.pitch_score !== null ? `${p.pitch_score}%` : "—"}</span>
                  <span>Ритм: {String(p.timing_score)}%</span>
                  <span>Баланс: {String(p.dynamics_score)}%</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#171724] p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-display text-lg font-semibold text-white">
                {user ? "У вас пока нет сохранённых исполнений" : "Войдите, чтобы сохранять результаты"}
              </h3>
              <p className="text-sm text-[#A1A1AA]">
                {user
                  ? "Выберите любую песню в каталоге, спойте в микрофон и сохраните AI-разбор в профиль."
                  : "Без авторизации вы тоже можете петь и получать мгновенный анализ, а профиль сохранит историю и достижения."}
              </p>
            </div>
            <Link
              href={user ? "/catalog" : "/profile"}
              className="shrink-0 rounded-xl bg-[#8B5CF6] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors"
            >
              {user ? "Выбрать песню" : "Войти / Регистрация"}
            </Link>
          </div>
        )}
      </section>

      {/* 6. Как работает AI-оценка */}
      <section id="how-it-works" className="border-y border-white/10 bg-[#11111B]/70 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#38BDF8]">Vocal Analysis Engine</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
              Как работает AI-оценка голоса
            </h2>
            <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed">
              Никаких случайных чисел. Итоговый балл от 0 до 100 рассчитывается из пяти измеримых акустических метрик:
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { name: "Pitch Accuracy", weight: "40%", desc: "YIN F0 определение высоты ноты и отклонение в центах от эталона.", color: "text-[#8B5CF6]" },
              { name: "Timing Accuracy", weight: "25%", desc: "Точность вступлений (onsets), соблюдение долей и пауз.", color: "text-[#38BDF8]" },
              { name: "Note Stability", weight: "15%", desc: "Ровность удержания звука с учётом естественного вибрато.", color: "text-[#EC4899]" },
              { name: "Completeness", weight: "10%", desc: "Полнота исполнения всех фраз без пропущенных фрагментов.", color: "text-[#22C55E]" },
              { name: "Dynamics", weight: "10%", desc: "Контроль громкости без клиппинга и случайных скачков.", color: "text-[#A855F7]" },
            ].map((item) => (
              <div key={item.name} className="rounded-2xl border border-white/10 bg-[#171724] p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className={`font-mono text-xl font-bold ${item.color}`}>{item.weight}</span>
                  <Sliders className="h-4 w-4 text-[#A1A1AA]" />
                </div>
                <h3 className="font-display text-base font-semibold text-white">{item.name}</h3>
                <p className="text-xs text-[#A1A1AA] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7. Преимущества платформы и 8. Блок достижений */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 space-y-16">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mb-8">Преимущества платформы</h2>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            <GlowingCard accent="cyan">
              <Upload className="h-6 w-6 text-[#38BDF8] mb-3" />
              <h3 className="font-display text-lg font-semibold text-white">Свои треки и YouTube</h3>
              <p className="mt-1.5 text-sm text-[#A1A1AA]">
                Поддержка MP3, WAV, M4A, AAC, FLAC и официального YouTube IFrame Player API с честным статусом анализа.
              </p>
            </GlowingCard>

            <GlowingCard accent="purple">
              <Sparkles className="h-6 w-6 text-[#A855F7] mb-3" />
              <h3 className="font-display text-lg font-semibold text-white">Студийный плеер</h3>
              <p className="mt-1.5 text-sm text-[#A1A1AA]">
                Синхронизация текста (пословная или построчная), смена тональности, темпа и живая визуализация голоса.
              </p>
            </GlowingCard>

            <GlowingCard accent="green">
              <ShieldCheck className="h-6 w-6 text-[#22C55E] mb-3" />
              <h3 className="font-display text-lg font-semibold text-white">Приватность по умолчанию</h3>
              <p className="mt-1.5 text-sm text-[#A1A1AA]">
                Микрофон включается только с вашего согласия, а публикации в рейтинг управляются вручную.
              </p>
            </GlowingCard>
          </div>
        </div>

        <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-[#171724] to-[#11111B] p-6 sm:p-10">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#A855F7]">Геймификация и прогресс</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
                Система достижений и рейтинг
              </h2>
            </div>
            <Link
              href="/leaderboard"
              className="inline-flex items-center gap-2 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#8B5CF6]/30 transition-colors"
            >
              <Trophy className="h-4 w-4 text-[#A855F7]" />
              <span>Открыть рейтинг</span>
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {[
              "Первое исполнение",
              "Первые 50 баллов",
              "Первые 80 баллов",
              "Первые 90 баллов",
              "10 песен",
              "50 песен",
              "Личный рекорд",
            ].map((title) => (
              <div
                key={title}
                className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#09090F]/70 p-4 text-center"
              >
                <Award className="h-6 w-6 text-[#A855F7]" />
                <span className="text-xs font-medium text-white">{title}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
