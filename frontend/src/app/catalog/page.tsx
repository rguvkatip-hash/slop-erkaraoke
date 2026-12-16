"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Search, Heart, Play, Clock, Music2, Sparkles, Filter } from "lucide-react";
import { fetchSongs, toggleFavoriteSong } from "@/lib/api";
import { Song } from "@/lib/types";
import { FluidTabs } from "@/components/ui/MotionPrimitives";
import { useAuth } from "@/components/AuthProvider";

const GENRES = [
  "Все",
  "Поп",
  "Рок",
  "Рэп",
  "Хип-хоп",
  "Ретро",
  "Электронная музыка",
  "Саундтреки",
  "Дуэты",
];

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function CatalogPage() {
  const { user } = useAuth();
  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState("Все");
  const [language, setLanguage] = useState<"all" | "ru" | "en">("all");
  const [sort, setSort] = useState<"popular" | "newest" | "duration">("popular");
  const [tab, setTab] = useState<"all" | "favorites" | "recent">("all");
  const [localFavs, setLocalFavs] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const savedFavs = JSON.parse(localStorage.getItem("ai_karaoke_favs") || "[]");
      const savedRec = JSON.parse(localStorage.getItem("ai_karaoke_recent") || "[]");
      if (Array.isArray(savedFavs)) setLocalFavs(savedFavs);
      if (Array.isArray(savedRec)) setRecentIds(savedRec);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchSongs({ sort })
      .then((list) => {
        if (active) setSongs(list);
      })
      .catch(() => {
        if (active) setSongs([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sort]);

  const handleToggleFav = async (songId: string) => {
    if (user) {
      try {
        const res = await toggleFavoriteSong(songId);
        setSongs((prev) =>
          prev.map((s) => (s.id === songId ? { ...s, is_favorite: res.is_favorite } : s))
        );
        return;
      } catch {
        // fallback to local
      }
    }
    setLocalFavs((prev) => {
      const next = prev.includes(songId) ? prev.filter((id) => id !== songId) : [...prev, songId];
      localStorage.setItem("ai_karaoke_favs", JSON.stringify(next));
      return next;
    });
  };

  const filteredSongs = useMemo(() => {
    return songs.filter((s) => {
      const isFav = user ? Boolean(s.is_favorite) : localFavs.includes(s.id);
      if (tab === "favorites" && !isFav) return false;
      if (tab === "recent" && !recentIds.includes(s.id)) return false;
      if (genre !== "Все" && s.genre !== genre) return false;
      if (language !== "all" && s.language !== language) return false;
      if (query.trim()) {
        const ql = query.toLowerCase().trim();
        if (
          !s.title.toLowerCase().includes(ql) &&
          !s.artist.toLowerCase().includes(ql) &&
          !s.genre.toLowerCase().includes(ql)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [songs, tab, genre, language, query, user, localFavs, recentIds]);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#38BDF8]">Каталог композиций</p>
          <h1 className="font-display text-3xl font-bold text-white mt-1">Выберите песню для исполнения</h1>
          <p className="mt-1.5 text-sm text-[#A1A1AA]">
            Демонстрационные треки оснащены синтезированным аккомпанементом и эталонной мелодией для честной проверки AI-оценки.
          </p>
        </div>

        <Link
          href="/upload"
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#8B5CF6]/20 hover:opacity-95 transition-opacity shrink-0"
        >
          <Sparkles className="h-4 w-4" />
          <span>Загрузить свой трек</span>
        </Link>
      </div>

      {/* Tabs + Search + Sort */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <FluidTabs
          layoutId="catalog-tabs"
          active={tab}
          onChange={setTab}
          tabs={[
            { id: "all", label: "Все песни" },
            { id: "favorites", label: "Избранное" },
            { id: "recent", label: "Недавно прослушанные" },
          ]}
        />

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по названию, артисту..."
              className="w-full rounded-xl border border-white/10 bg-[#171724] pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-[#A1A1AA] focus:border-[#8B5CF6] focus:outline-none"
            />
          </div>

          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as "all" | "ru" | "en")}
            aria-label="Фильтр по языку"
            className="rounded-xl border border-white/10 bg-[#171724] px-3.5 py-2.5 text-sm text-white focus:border-[#8B5CF6] focus:outline-none cursor-pointer"
          >
            <option value="all">Все языки</option>
            <option value="ru">Русские песни</option>
            <option value="en">Зарубежные песни</option>
          </select>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as "popular" | "newest" | "duration")}
            aria-label="Сортировка"
            className="rounded-xl border border-white/10 bg-[#171724] px-3.5 py-2.5 text-sm text-white focus:border-[#8B5CF6] focus:outline-none cursor-pointer"
          >
            <option value="popular">По популярности</option>
            <option value="newest">Сначала новинки</option>
            <option value="duration">По длительности</option>
          </select>
        </div>
      </div>

      {/* Genre Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        <Filter className="h-4 w-4 text-[#A1A1AA] shrink-0 mr-1" />
        {GENRES.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGenre(g)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              genre === g
                ? "bg-[#8B5CF6] text-white"
                : "border border-white/10 bg-[#171724] text-[#A1A1AA] hover:text-white"
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-48 rounded-2xl border border-white/5 bg-[#171724] animate-pulse" />
          ))}
        </div>
      ) : filteredSongs.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#171724] p-10 text-center space-y-3">
          <Music2 className="mx-auto h-10 w-10 text-[#A1A1AA]" />
          <h3 className="font-display text-lg font-semibold text-white">Подходящих песен не найдено</h3>
          <p className="text-sm text-[#A1A1AA]">
            Попробуйте сбросить фильтры или загрузите собственный аудиофайл.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredSongs.map((song) => {
            const isFav = user ? Boolean(song.is_favorite) : localFavs.includes(song.id);
            return (
              <div
                key={song.id}
                className="group rounded-2xl border border-white/10 bg-[#171724] p-5 flex flex-col justify-between gap-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#8B5CF6]/50"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className="h-14 w-14 shrink-0 rounded-xl flex items-center justify-center text-white shadow-md"
                      style={{ background: song.cover_url }}
                    >
                      <Music2 className="h-6 w-6" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-base font-semibold text-white">
                        {song.title}
                      </h3>
                      <p className="truncate text-sm text-[#A1A1AA]">{song.artist}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
                        <span className="rounded-md bg-white/5 px-2 py-0.5 text-white/80">{song.genre}</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatDuration(song.duration)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleFav(song.id)}
                    aria-label={isFav ? "Удалить из избранного" : "Добавить в избранное"}
                    className={`rounded-lg p-2 transition-colors cursor-pointer ${
                      isFav ? "text-[#EC4899] bg-[#EC4899]/10" : "text-[#A1A1AA] hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${isFav ? "fill-current" : ""}`} />
                  </button>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-white/5">
                  <span className="text-[11px] text-[#A1A1AA]">
                    {song.is_demo ? "Демо (синтез + эталон)" : "Загруженный трек"}
                  </span>
                  <Link
                    href={`/player/${song.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#A855F7] px-4 py-2 text-xs font-semibold text-white shadow-md shadow-[#8B5CF6]/20 hover:opacity-95 transition-opacity"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Запустить</span>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
