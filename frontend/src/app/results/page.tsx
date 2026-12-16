"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { animate } from "animejs";
import {
  RotateCcw,
  Save,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
  TrendingUp,
  Award,
  Lock,
  Globe,
} from "lucide-react";
import { Song, VocalAnalysisResult } from "@/lib/types";
import { savePerformance } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";
import { GlowingCard } from "@/components/ui/MotionPrimitives";

interface StoredResult {
  song: Song;
  analysis: VocalAnalysisResult;
  framesCount: number;
}

export default function ResultsPage() {
  const { user } = useAuth();
  const [data, setData] = useState<StoredResult | null>(null);
  const [displayScore, setDisplayScore] = useState(0);
  const [isPublic, setIsPublic] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [unlockedAchs, setUnlockedAchs] = useState<Array<{ id: string; title: string; description: string }>>([]);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("ai_karaoke_last_result");
      if (raw) {
        const parsed = JSON.parse(raw) as StoredResult;
        setData(parsed);

        const target = parsed.analysis.final_score;
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reduced) {
          setDisplayScore(target);
        } else {
          const obj = { val: 0 };
          animate(obj, {
            val: target,
            duration: 1100,
            ease: "outCubic",
            onUpdate: () => setDisplayScore(Math.round(obj.val * 10) / 10),
          });
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const handleSave = async () => {
    if (!data) return;
    if (!user) {
      setSaveError("Войдите в профиль, чтобы сохранить результат и открыть достижения.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const res = await savePerformance({
        song_id: data.song.id,
        is_public: isPublic,
        final_score: data.analysis.final_score,
        pitch_score: data.analysis.metrics.pitch_accuracy,
        timing_score: data.analysis.metrics.timing_accuracy,
        stability_score: data.analysis.metrics.note_stability,
        completeness_score: data.analysis.metrics.completeness,
        dynamics_score: data.analysis.metrics.dynamics,
        analysis_json: data.analysis,
      });
      setSavedMsg("Результат сохранён в личном кабинете!");
      setUnlockedAchs(res.unlocked_achievements || []);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Ошибка сохранения");
    } finally {
      setSaving(false);
    }
  };

  if (!data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center space-y-4">
        <Sparkles className="mx-auto h-10 w-10 text-[#A855F7]" />
        <h1 className="font-display text-2xl font-bold text-white">Пока нет свежего результата анализа</h1>
        <p className="text-sm text-[#A1A1AA]">
          Выберите песню в каталоге, включите микрофон и завершите исполнение, чтобы увидеть подробный AI-разбор.
        </p>
        <Link href="/catalog" className="inline-block rounded-xl bg-[#8B5CF6] px-5 py-2.5 text-sm font-semibold text-white">
          Перейти в каталог
        </Link>
      </div>
    );
  }

  const { song, analysis } = data;
  const radius = 78;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (Math.min(100, displayScore) / 100) * circumference;

  const metricCards = [
    {
      label: "Попадание в ноты",
      sub: "Pitch Accuracy (40%)",
      val: analysis.metrics.pitch_accuracy,
      color: "text-[#8B5CF6]",
    },
    {
      label: "Точность ритма",
      sub: "Timing Accuracy (25%)",
      val: analysis.metrics.timing_accuracy,
      color: "text-[#38BDF8]",
    },
    {
      label: "Устойчивость голоса",
      sub: "Note Stability (15%)",
      val: analysis.metrics.note_stability,
      color: "text-[#EC4899]",
    },
    {
      label: "Полнота исполнения",
      sub: "Completeness (10%)",
      val: analysis.metrics.completeness,
      color: "text-[#22C55E]",
    },
    {
      label: "Динамика",
      sub: "Dynamics (10%)",
      val: analysis.metrics.dynamics,
      color: "text-[#A855F7]",
    },
  ];

  // Build SVG polyline points for timeline
  const pts = analysis.timeline || [];
  const accPoints = pts
    .map((p, idx) => {
      if (p.accuracy === null) return null;
      const x = pts.length > 1 ? (idx / (pts.length - 1)) * 560 + 20 : 300;
      const y = 130 - (p.accuracy / 100) * 110;
      return `${x},${y}`;
    })
    .filter(Boolean)
    .join(" ");

  const maxHz = Math.max(400, ...pts.map((p) => Math.max(p.userHz || 0, p.refHz || 0)));
  const minHz = 70;
  const hzToY = (hz: number) => 130 - ((Math.min(maxHz, Math.max(minHz, hz)) - minHz) / (maxHz - minHz)) * 110;

  const userPitchPoints = pts
    .map((p, idx) => {
      const x = pts.length > 1 ? (idx / (pts.length - 1)) * 560 + 20 : 300;
      return `${x},${hzToY(p.userHz)}`;
    })
    .join(" ");

  const refPitchPoints = pts
    .filter((p) => p.refHz !== null)
    .map((p, idx, arr) => {
      const x = arr.length > 1 ? (idx / (arr.length - 1)) * 560 + 20 : 300;
      return `${x},${hzToY(p.refHz!)}`;
    })
    .join(" ");

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header & Main Score Circle */}
      <div className="rounded-3xl border border-white/10 bg-[#171724] p-6 sm:p-10 flex flex-col items-center text-center space-y-5">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#38BDF8]">
          {song.title} · {song.artist}
        </p>

        <div className="relative flex items-center justify-center">
          <svg width="190" height="190" className="-rotate-90">
            <circle cx="95" cy="95" r={radius} stroke="rgba(255,255,255,0.08)" strokeWidth="12" fill="none" />
            <circle
              cx="95"
              cy="95"
              r={radius}
              stroke="url(#scoreGrad)"
              strokeWidth="12"
              strokeLinecap="round"
              fill="none"
              strokeDasharray={circumference}
              strokeDashoffset={strokeOffset}
            />
            <defs>
              <linearGradient id="scoreGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#8B5CF6" />
                <stop offset="50%" stopColor="#EC4899" />
                <stop offset="100%" stopColor="#38BDF8" />
              </linearGradient>
            </defs>
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-display text-4xl font-bold text-white">{displayScore}</span>
            <span className="text-xs text-[#A1A1AA]">из 100 баллов</span>
          </div>
        </div>

        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">{analysis.verdict}</h1>

        {/* Privacy & Actions */}
        <div className="flex flex-col sm:flex-row items-center gap-4 pt-2">
          <label className="inline-flex items-center gap-2 text-xs text-[#A1A1AA] cursor-pointer">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="accent-[#8B5CF6] h-4 w-4 rounded"
            />
            {isPublic ? <Globe className="h-3.5 w-3.5 text-[#38BDF8]" /> : <Lock className="h-3.5 w-3.5" />}
            <span>Опубликовать в общий рейтинг (по желанию)</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href={`/player/${song.id}`}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#11111B] px-5 py-2.5 text-sm font-semibold text-white hover:border-[#8B5CF6] transition-colors"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Спеть ещё раз</span>
          </Link>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || Boolean(savedMsg)}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#8B5CF6]/25 hover:opacity-95 disabled:opacity-60 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            <span>{savedMsg ? "Сохранено" : saving ? "Сохранение..." : "Сохранить результат"}</span>
          </button>
        </div>

        {savedMsg && (
          <div className="inline-flex items-center gap-2 rounded-xl border border-[#22C55E]/30 bg-[#22C55E]/10 px-4 py-2 text-sm text-[#22C55E]">
            <CheckCircle2 className="h-4 w-4" />
            <span>{savedMsg}</span>
          </div>
        )}

        {saveError && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-200">
            {saveError}{" "}
            <Link href="/profile" className="underline font-semibold">
              Войти →
            </Link>
          </div>
        )}
      </div>

      {/* Warnings if any */}
      {analysis.warnings.length > 0 && (
        <div className="space-y-2">
          {analysis.warnings.map((w, i) => (
            <div
              key={i}
              className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200"
            >
              <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Unlocked Achievements */}
      {unlockedAchs.length > 0 && (
        <div className="rounded-2xl border border-[#22C55E]/30 bg-[#22C55E]/10 p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#22C55E]">
            <Award className="h-5 w-5" />
            <span>Новые достижения разблокированы!</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {unlockedAchs.map((a) => (
              <span key={a.id} className="rounded-lg bg-[#09090F]/70 px-3 py-1.5 text-xs font-medium text-white border border-white/10">
                {a.title}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 5 Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {metricCards.map((m) => (
          <GlowingCard key={m.label}>
            <p className="text-xs text-[#A1A1AA]">{m.sub}</p>
            <p className={`mt-2 font-mono text-3xl font-bold ${m.color}`}>
              {m.val !== null ? `${m.val}%` : "Н/Д"}
            </p>
            <p className="mt-1 font-display text-sm font-semibold text-white">{m.label}</p>
          </GlowingCard>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-[#171724] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-white">График точности по времени</h2>
            <TrendingUp className="h-4 w-4 text-[#38BDF8]" />
          </div>
          {accPoints ? (
            <svg viewBox="0 0 600 150" className="w-full h-40 rounded-xl bg-[#09090F]">
              <polyline fill="none" stroke="#38BDF8" strokeWidth="2.5" points={accPoints} />
            </svg>
          ) : (
            <div className="h-40 rounded-xl bg-[#09090F] flex items-center justify-center text-xs text-[#A1A1AA] px-4 text-center">
              Недостаточно данных с эталонной мелодией для построения графика точности.
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#171724] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-white">Высота голоса vs эталон (Hz)</h2>
            <span className="text-[11px] text-[#A1A1AA]">
              <span className="text-[#EC4899]">● Голос</span> · <span className="text-[#22C55E]">● Эталон</span>
            </span>
          </div>
          {userPitchPoints ? (
            <svg viewBox="0 0 600 150" className="w-full h-40 rounded-xl bg-[#09090F]">
              {refPitchPoints && (
                <polyline fill="none" stroke="#22C55E" strokeWidth="2" strokeDasharray="5 4" points={refPitchPoints} />
              )}
              <polyline fill="none" stroke="#EC4899" strokeWidth="2.5" points={userPitchPoints} />
            </svg>
          ) : (
            <div className="h-40 rounded-xl bg-[#09090F] flex items-center justify-center text-xs text-[#A1A1AA] px-4 text-center">
              Голосовые фреймы не зафиксированы — включите микрофон во время пения.
            </div>
          )}
        </div>
      </div>

      {/* Fragments & Recommendations */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-[#171724] p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-white">Разбор фрагментов</h2>
          <div className="space-y-3 text-sm">
            <div className="rounded-xl border border-[#22C55E]/25 bg-[#22C55E]/10 p-3.5">
              <p className="text-xs font-semibold text-[#22C55E]">Лучший музыкальный фрагмент</p>
              <p className="mt-1 text-white">
                {analysis.best_fragment ? analysis.best_fragment.label : "Не определён (нет эталонной разметки)"}
              </p>
            </div>
            <div className="rounded-xl border border-[#EC4899]/25 bg-[#EC4899]/10 p-3.5">
              <p className="text-xs font-semibold text-[#EC4899]">Фрагмент для дополнительной практики</p>
              <p className="mt-1 text-white">
                {analysis.weakest_fragment ? analysis.weakest_fragment.label : "Не определён (нет эталонной разметки)"}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#171724] p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-white">Рекомендации AI-коуча</h2>
          <ul className="space-y-2.5 text-sm text-[#A1A1AA]">
            {analysis.recommendations.map((rec, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#8B5CF6] shrink-0" />
                <span>{rec}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
