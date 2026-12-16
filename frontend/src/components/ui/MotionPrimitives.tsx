"use client";

import React, { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { animate, stagger } from "animejs";
import { Disc3, Sparkles } from "lucide-react";

export function GlowingCard({
  children,
  className = "",
  accent = "purple",
}: {
  children: React.ReactNode;
  className?: string;
  accent?: "purple" | "cyan" | "pink" | "green";
}) {
  const gradMap = {
    purple: "from-[#8B5CF6]/40 via-[#A855F7]/20 to-[#38BDF8]/30",
    cyan: "from-[#38BDF8]/40 via-[#8B5CF6]/20 to-[#22C55E]/30",
    pink: "from-[#EC4899]/40 via-[#A855F7]/20 to-[#8B5CF6]/30",
    green: "from-[#22C55E]/40 via-[#38BDF8]/20 to-[#8B5CF6]/30",
  };

  return (
    <div className={`group relative rounded-2xl p-[1px] transition-transform duration-300 hover:-translate-y-0.5 ${className}`}>
      <div
        className={`pointer-events-none absolute inset-0 rounded-2xl bg-gradient-to-br ${gradMap[accent]} opacity-35 transition-opacity duration-300 group-hover:opacity-90`}
      />
      <div className="relative h-full rounded-[15px] bg-[#171724]/95 backdrop-blur-xl p-5 border border-white/5">
        {children}
      </div>
    </div>
  );
}

export function FluidTabs<T extends string>({
  tabs,
  active,
  onChange,
  layoutId = "fluid-tab",
}: {
  tabs: Array<{ id: T; label: string; icon?: React.ReactNode }>;
  active: T;
  onChange: (id: T) => void;
  layoutId?: string;
}) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-[#11111B] p-1">
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`relative flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors duration-200 cursor-pointer ${
              isActive ? "text-white" : "text-[#A1A1AA] hover:text-white"
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: "spring", stiffness: 380, damping: 30 }}
                className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#8B5CF6]/30 to-[#A855F7]/30 border border-[#8B5CF6]/40"
              />
            )}
            <span className="relative z-10 flex items-center gap-1.5">
              {tab.icon}
              {tab.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function NowPlayingWidget({
  title,
  artist,
  active,
}: {
  title: string;
  artist: string;
  active: boolean;
}) {
  const barsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!barsRef.current) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const bars = barsRef.current.querySelectorAll(".kokonut-bar");

    if (active && !reduced) {
      const anim = animate(bars, {
        scaleY: [0.25, 1, 0.35],
        duration: 700,
        delay: stagger(70, { from: "center" }),
        loop: true,
        alternate: true,
        ease: "inOutQuad",
      });
      return () => {
        anim.pause();
      };
    } else {
      animate(bars, { scaleY: 0.2, duration: 220, ease: "outQuad" });
    }
  }, [active]);

  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#171724]/90 px-4 py-3 backdrop-blur-xl">
      <div className="flex items-center gap-3 min-w-0">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#8B5CF6]/30 to-[#EC4899]/30 border border-[#8B5CF6]/40 text-[#A855F7] ${
            active ? "animate-spin" : ""
          }`}
          style={{ animationDuration: "6s" }}
        >
          <Disc3 className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">{title}</p>
          <p className="truncate text-xs text-[#A1A1AA]">{artist}</p>
        </div>
      </div>

      <div ref={barsRef} className="flex h-7 items-end gap-1 shrink-0" aria-hidden="true">
        {Array.from({ length: 10 }).map((_, idx) => (
          <div
            key={idx}
            className="kokonut-bar h-full w-1 origin-bottom rounded-full bg-gradient-to-t from-[#8B5CF6] to-[#38BDF8]"
            style={{ transform: "scaleY(0.2)" }}
          />
        ))}
      </div>
    </div>
  );
}

export function AiLoadingState({ label = "AI анализирует вокальные характеристики..." }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-[#8B5CF6]/30 bg-[#171724]/90 p-8 text-center">
      <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-[#8B5CF6]/20 border border-[#8B5CF6]/40">
        <Sparkles className="h-7 w-7 text-[#A855F7]" />
      </div>
      <div className="space-y-1">
        <p className="font-display text-base font-semibold text-white">{label}</p>
        <p className="text-xs text-[#A1A1AA]">
          Определение F0 (YIN) · Выравнивание по нотам · Оценка ритма и динамики
        </p>
      </div>
    </div>
  );
}
