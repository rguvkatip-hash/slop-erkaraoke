"use client";

import React, { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Users, Crown, ArrowRight, ShieldCheck, Sparkles, VolumeX, RotateCcw } from "lucide-react";
import { createPartyRoom, fetchPartyRoom } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";

export default function PartyLobbyPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();

  const [hostNick, setHostNick] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [joinNick, setJoinNick] = useState("");
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeRoom, setActiveRoom] = useState<{ code: string; nickname: string; isHost: boolean } | null>(null);

  useEffect(() => {
    const codeFromUrl = searchParams.get("code");
    if (codeFromUrl) {
      setJoinCode(codeFromUrl.toUpperCase().trim());
    }
    if (user?.username) {
      setHostNick((prev) => prev || user.username);
      setJoinNick((prev) => prev || user.username);
    }

    try {
      const rawActive = localStorage.getItem("sloper_active_party");
      if (rawActive) {
        const parsed = JSON.parse(rawActive) as {
          room_code: string;
          nickname: string;
          host_secret?: string;
        };
        if (parsed?.room_code) {
          fetchPartyRoom(parsed.room_code)
            .then(() => {
              setActiveRoom({
                code: parsed.room_code,
                nickname: parsed.nickname,
                isHost: Boolean(parsed.host_secret),
              });
            })
            .catch(() => {
              localStorage.removeItem("sloper_active_party");
            });
        }
      }
    } catch {
      // ignore
    }
  }, [searchParams, user]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hostNick.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const res = await createPartyRoom(hostNick.trim());
      const payload = {
        room_code: res.room_code,
        participant_id: res.participant_id,
        host_secret: res.host_secret,
        nickname: hostNick.trim(),
      };
      sessionStorage.setItem(`party_auth_${res.room_code}`, JSON.stringify(payload));
      localStorage.setItem(`party_auth_${res.room_code}`, JSON.stringify(payload));
      localStorage.setItem("sloper_active_party", JSON.stringify(payload));
      router.push(`/party/${res.room_code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось создать комнату");
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = joinCode.toUpperCase().trim();
    if (!cleanCode || !joinNick.trim()) return;
    setJoining(true);
    setError(null);
    try {
      const data = await fetchPartyRoom(cleanCode);
      // Preserve existing host credentials if this browser created the room
      let existing: { participant_id?: string; host_secret?: string } | null = null;
      try {
        const saved =
          localStorage.getItem(`party_auth_${cleanCode}`) ||
          sessionStorage.getItem(`party_auth_${cleanCode}`);
        if (saved) existing = JSON.parse(saved);
      } catch {
        // ignore
      }

      if (!existing?.host_secret && data.room.participants.length >= data.room.max_players) {
        setError("Комната уже заполнена (максимум 8 участников).");
        setJoining(false);
        return;
      }

      const payload = {
        room_code: cleanCode,
        participant_id: existing?.participant_id || `guest-${Math.random().toString(36).slice(2, 10)}`,
        host_secret: existing?.host_secret || "",
        nickname: joinNick.trim(),
      };
      sessionStorage.setItem(`party_auth_${cleanCode}`, JSON.stringify(payload));
      localStorage.setItem(`party_auth_${cleanCode}`, JSON.stringify(payload));
      localStorage.setItem("sloper_active_party", JSON.stringify(payload));
      router.push(`/party/${cleanCode}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Комната не найдена");
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="text-center max-w-2xl mx-auto space-y-3">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#8B5CF6]/35 bg-[#8B5CF6]/10 px-3.5 py-1.5 text-xs font-medium text-[#A855F7]">
          <Users className="h-3.5 w-3.5" />
          <span>Party Mode · От 1 до 8 игроков</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
          Пойте вместе в одной комнате
        </h1>
        <p className="text-sm sm:text-base text-[#A1A1AA]">
          Создайте комнату, отправьте ссылку друзьям — код подставится автоматически. Друзья предлагают треки, главный выбирает песню, а баллы каждого участника отображаются в реальном времени в правом верхнем углу.
        </p>
      </div>

      {/* Key Party Guarantees */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-[#171724] p-4 flex items-start gap-3">
          <VolumeX className="h-5 w-5 text-[#38BDF8] shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-white">Без эха и чужих голосов</p>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Голос анализируется локально в вашем браузере — вы не слышите микрофоны других игроков, только музыку и баллы.
            </p>
          </div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#171724] p-4 flex items-start gap-3">
          <Crown className="h-5 w-5 text-[#A855F7] shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-white">Главный управляет треком</p>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Гости предлагают любые песни прямо на экран, а создатель комнаты решает, какую композицию запустить.
            </p>
          </div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#171724] p-4 flex items-start gap-3">
          <Sparkles className="h-5 w-5 text-[#22C55E] shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-white">Живой рейтинг на экране</p>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              В правом верхнем углу постоянно обновляются баллы (0–100) и сразу видно, кто сейчас побеждает.
            </p>
          </div>
        </div>
      </div>

      {activeRoom && (
        <div className="rounded-2xl border border-[#22C55E]/40 bg-[#22C55E]/10 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-bold text-white">
              Ваша активная комната: <span className="font-mono text-[#22C55E]">{activeRoom.code}</span>
            </p>
            <p className="text-xs text-[#A1A1AA]">
              Вы входите как <strong>{activeRoom.nickname}</strong> ({activeRoom.isHost ? "Главный" : "Слопер"})
            </p>
          </div>
          <Link
            href={`/party/${activeRoom.code}`}
            className="inline-flex items-center gap-2 rounded-xl bg-[#22C55E] px-5 py-2.5 text-sm font-bold text-[#09090F] hover:bg-[#16A34A] transition-colors shrink-0"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Вернуться в пати</span>
          </Link>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300 text-center">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Create Room */}
        <form
          onSubmit={handleCreate}
          className="rounded-3xl border border-[#8B5CF6]/30 bg-[#171724] p-6 sm:p-8 space-y-5 flex flex-col justify-between"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <Crown className="h-5 w-5 text-[#A855F7]" />
              <h2 className="font-display text-xl font-bold text-white">Создать комнату</h2>
            </div>
            <p className="text-xs text-[#A1A1AA]">
              Вы станете главным (хостом), получите код и ссылку-приглашение для друзей.
            </p>
            <div>
              <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">Ваш никнейм</label>
              <input
                type="text"
                required
                maxLength={24}
                value={hostNick}
                onChange={(e) => setHostNick(e.target.value)}
                placeholder="Например, AlexVoice"
                className="w-full rounded-xl border border-white/10 bg-[#11111B] px-4 py-3 text-sm text-white placeholder:text-[#A1A1AA] focus:border-[#8B5CF6] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={creating}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#8B5CF6]/25 hover:opacity-95 disabled:opacity-50 cursor-pointer"
          >
            <span>{creating ? "Создание..." : "Создать пати-комнату"}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        {/* Join Room */}
        <form
          onSubmit={handleJoin}
          className="rounded-3xl border border-white/10 bg-[#171724] p-6 sm:p-8 space-y-5 flex flex-col justify-between"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-[#38BDF8]" />
              <h2 className="font-display text-xl font-bold text-white">Войти в комнату</h2>
            </div>
            <p className="text-xs text-[#A1A1AA]">
              Если вы перешли по ссылке от друга, код комнаты уже подставлен. Введите только свой никнейм.
            </p>
            <div>
              <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">Код комнаты</label>
              <input
                type="text"
                required
                maxLength={10}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Например, K7M9P2"
                className="w-full rounded-xl border border-white/10 bg-[#11111B] px-4 py-3 font-mono text-sm uppercase tracking-widest text-white placeholder:text-[#A1A1AA] focus:border-[#38BDF8] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">Ваш никнейм</label>
              <input
                type="text"
                required
                maxLength={24}
                value={joinNick}
                onChange={(e) => setJoinNick(e.target.value)}
                placeholder="Как вас подписать в рейтинге?"
                className="w-full rounded-xl border border-white/10 bg-[#11111B] px-4 py-3 text-sm text-white placeholder:text-[#A1A1AA] focus:border-[#38BDF8] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={joining}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/15 py-3.5 text-sm font-semibold text-white hover:bg-[#38BDF8]/25 disabled:opacity-50 cursor-pointer"
          >
            <span>{joining ? "Подключение..." : "Присоединиться к пати"}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
