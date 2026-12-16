"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Award, Trash2, LogOut, Globe, Lock, User as UserIcon, Play } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { deleteAccount, deletePerformance, fetchMe, updatePerformanceVisibility } from "@/lib/api";

export default function ProfilePage() {
  const { user, loading, login, register, logout } = useAuth();
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  const [profileData, setProfileData] = useState<{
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
  } | null>(null);

  const loadProfile = async () => {
    try {
      const res = await fetchMe();
      setProfileData(res);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (user) void loadProfile();
  }, [user]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      if (authMode === "login") {
        await login(email, password);
      } else {
        await register(username, email, password);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Ошибка авторизации");
    }
  };

  const handleToggleVis = async (perfId: string, currentPub: boolean) => {
    await updatePerformanceVisibility(perfId, !currentPub);
    await loadProfile();
  };

  const handleDeletePerf = async (perfId: string) => {
    await deletePerformance(perfId);
    await loadProfile();
  };

  const handleDeleteAccount = async () => {
    if (!confirm("Удалить аккаунт и все связанные записи исполнений? Это действие необратимо.")) return;
    await deleteAccount();
    logout();
  };

  if (loading) {
    return <div className="mx-auto max-w-4xl px-4 py-16 text-center text-[#A1A1AA]">Загрузка профиля...</div>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-3xl border border-white/10 bg-[#171724] p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-1">
            <UserIcon className="mx-auto h-10 w-10 text-[#8B5CF6]" />
            <h1 className="font-display text-2xl font-bold text-white">
              {authMode === "login" ? "Вход в sloperKAraoke" : "Создать профиль"}
            </h1>
            <p className="text-xs text-[#A1A1AA]">
              Сохраняйте результаты, отслеживайте прогресс и открывайте достижения.
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {authMode === "register" && (
              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1">Никнейм</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#11111B] px-3.5 py-2.5 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[#A1A1AA] mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#11111B] px-3.5 py-2.5 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#A1A1AA] mb-1">Пароль</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#11111B] px-3.5 py-2.5 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
              />
            </div>

            {authError && <p className="text-xs text-red-400">{authError}</p>}

            <button
              type="submit"
              className="w-full rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] py-3 text-sm font-semibold text-white cursor-pointer"
            >
              {authMode === "login" ? "Войти" : "Зарегистрироваться"}
            </button>
          </form>

          <div className="text-center text-xs text-[#A1A1AA]">
            {authMode === "login" ? (
              <button type="button" onClick={() => setAuthMode("register")} className="text-[#38BDF8] hover:underline cursor-pointer">
                Нет аккаунта? Зарегистрироваться
              </button>
            ) : (
              <button type="button" onClick={() => setAuthMode("login")} className="text-[#38BDF8] hover:underline cursor-pointer">
                Уже есть аккаунт? Войти
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const stats = profileData?.stats;
  const unlockedIds = new Set((profileData?.unlocked_achievements || []).map((a) => String(a.id)));

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="rounded-3xl border border-white/10 bg-[#171724] p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-[#8B5CF6] to-[#EC4899] flex items-center justify-center text-2xl font-bold text-white">
            {user.username.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-white">{user.username}</h1>
            <p className="text-xs text-[#A1A1AA]">
              {user.email} · Регистрация: {new Date(user.created_at).toLocaleDateString("ru-RU")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#11111B] px-4 py-2 text-xs font-medium text-white hover:bg-white/5 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Выйти</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDeleteAccount()}
            className="inline-flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-2 text-xs font-medium text-red-300 hover:bg-red-500/20 cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
            <span>Удалить аккаунт</span>
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {[
          { label: "Исполнено песен", val: stats?.total_songs ?? 0 },
          { label: "Средний балл", val: stats?.avg_score ?? 0 },
          { label: "Лучший результат", val: stats?.best_score ?? 0 },
          { label: "Средний Pitch", val: stats?.avg_pitch !== null && stats?.avg_pitch !== undefined ? `${stats.avg_pitch}%` : "—" },
          { label: "Средний Timing", val: `${stats?.avg_timing ?? 0}%` },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-white/10 bg-[#171724] p-4">
            <p className="text-xs text-[#A1A1AA]">{s.label}</p>
            <p className="mt-1 font-mono text-2xl font-bold text-white">{s.val}</p>
          </div>
        ))}
      </div>

      {/* Achievements */}
      <div className="rounded-2xl border border-white/10 bg-[#171724] p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-white">Достижения</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {(profileData?.all_achievements || []).map((a) => {
            const unlocked = unlockedIds.has(String(a.id));
            return (
              <div
                key={String(a.id)}
                className={`rounded-2xl border p-4 text-center space-y-1.5 ${
                  unlocked
                    ? "border-[#22C55E]/40 bg-[#22C55E]/10"
                    : "border-white/5 bg-[#11111B] opacity-50"
                }`}
              >
                <Award className={`mx-auto h-6 w-6 ${unlocked ? "text-[#22C55E]" : "text-[#A1A1AA]"}`} />
                <p className="text-xs font-semibold text-white">{String(a.title)}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Performance History */}
      <div className="rounded-2xl border border-white/10 bg-[#171724] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-white">История исполнений</h2>
          <Link href="/catalog" className="text-xs font-medium text-[#38BDF8] hover:underline">
            Спеть новую песню →
          </Link>
        </div>

        {!profileData?.performances?.length ? (
          <p className="text-sm text-[#A1A1AA]">Вы ещё не сохранили ни одного исполнения.</p>
        ) : (
          <div className="divide-y divide-white/5">
            {profileData.performances.map((p) => {
              const isPub = Boolean(p.is_public);
              return (
                <div key={String(p.id)} className="flex flex-wrap items-center justify-between gap-4 py-3.5">
                  <div>
                    <p className="font-display text-sm font-semibold text-white">{String(p.song_title)}</p>
                    <p className="text-xs text-[#A1A1AA]">
                      {String(p.song_artist)} · {new Date(String(p.created_at)).toLocaleString("ru-RU")}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="rounded-lg bg-[#8B5CF6]/20 px-3 py-1 font-mono text-sm font-bold text-[#A855F7]">
                      {String(p.final_score)} / 100
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleToggleVis(String(p.id), isPub)}
                      title={isPub ? "Публичное (видно в рейтинге)" : "Приватное"}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
                    >
                      {isPub ? <Globe className="h-3.5 w-3.5 text-[#38BDF8]" /> : <Lock className="h-3.5 w-3.5" />}
                      <span>{isPub ? "Публично" : "Приватно"}</span>
                    </button>
                    <Link
                      href={`/player/${String(p.song_id)}`}
                      className="rounded-lg border border-white/10 p-1.5 text-[#A1A1AA] hover:text-white"
                      aria-label="Спеть снова"
                    >
                      <Play className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleDeletePerf(String(p.id))}
                      aria-label="Удалить запись"
                      className="rounded-lg border border-red-500/20 p-1.5 text-red-400 hover:bg-red-500/10 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
