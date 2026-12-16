"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { animate, stagger } from "animejs";
import { Mic2, Upload, Sparkles, Activity, Radio } from "lucide-react";

export default function HeroStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const heroTextRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced && heroTextRef.current) {
      const items = heroTextRef.current.querySelectorAll(".hero-stagger");
      animate(items, {
        opacity: [0, 1],
        translateY: [20, 0],
        duration: 650,
        delay: stagger(90),
        ease: "outCubic",
      });
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let animId = 0;
    let pointerX = 0.5;
    let pointerY = 0.5;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const particles = Array.from({ length: 42 }, (_, i) => ({
      x: (i * 0.024 + 0.05) % 1,
      y: ((i * 0.137) % 0.7) + 0.15,
      r: (i % 3) + 1.2,
      speed: 0.00025 + (i % 5) * 0.00012,
      hue: i % 3 === 0 ? "#8B5CF6" : i % 3 === 1 ? "#38BDF8" : "#EC4899",
    }));

    const onMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointerX = (e.clientX - rect.left) / Math.max(1, rect.width);
      pointerY = (e.clientY - rect.top) / Math.max(1, rect.height);
    };
    canvas.addEventListener("mousemove", onMove);

    let t = 0;
    const draw = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      ctx.clearRect(0, 0, w, h);

      // Subtle glowing gradient backdrop
      const grad = ctx.createRadialGradient(
        w * pointerX,
        h * pointerY,
        10,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.7
      );
      grad.addColorStop(0, "rgba(139, 92, 246, 0.18)");
      grad.addColorStop(0.5, "rgba(56, 189, 248, 0.06)");
      grad.addColorStop(1, "rgba(9, 9, 15, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Dual glowing sound waves
      const waves = [
        { color: "rgba(139, 92, 246, 0.7)", amp: 28, freq: 0.012, phase: t * 1.4, width: 2.2 },
        { color: "rgba(56, 189, 248, 0.65)", amp: 20, freq: 0.017, phase: -t * 1.1, width: 1.8 },
        { color: "rgba(236, 72, 153, 0.45)", amp: 14, freq: 0.023, phase: t * 0.8 + 1.2, width: 1.4 },
      ];

      for (const wave of waves) {
        ctx.beginPath();
        ctx.strokeStyle = wave.color;
        ctx.lineWidth = wave.width;
        for (let x = 0; x <= w; x += 6) {
          const env = Math.sin((x / w) * Math.PI);
          const y =
            h * 0.54 +
            Math.sin(x * wave.freq + wave.phase) * wave.amp * env +
            Math.cos(x * wave.freq * 0.5 - wave.phase) * (wave.amp * 0.35) * env;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Particles
      for (const p of particles) {
        if (!reduced) {
          p.x = (p.x + p.speed) % 1;
        }
        const px = p.x * w;
        const py = p.y * h + Math.sin(t * 1.5 + p.x * 10) * 8;
        ctx.beginPath();
        ctx.fillStyle = p.hue;
        ctx.globalAlpha = 0.65;
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      if (!reduced) {
        t += 0.025;
        animId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("mousemove", onMove);
    };
  }, []);

  return (
    <section className="relative overflow-hidden border-b border-white/10 bg-[#09090F]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
          <div ref={heroTextRef} className="lg:col-span-7 space-y-6">
            <div className="hero-stagger inline-flex items-center gap-2 rounded-full border border-[#8B5CF6]/35 bg-[#8B5CF6]/10 px-3.5 py-1.5 text-xs font-medium text-[#A855F7]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI Vocal Scoring · YIN F0 + Анализ ритма</span>
            </div>

            <h1 className="hero-stagger font-display text-3xl sm:text-5xl lg:text-[3.25rem] font-bold tracking-tight leading-[1.12] text-white">
              Пой любимые песни.{" "}
              <span className="bg-gradient-to-r from-[#8B5CF6] via-[#EC4899] to-[#38BDF8] bg-clip-text text-transparent animate-gradient-text">
                Узнай свой настоящий вокальный балл
              </span>
            </h1>

            <p className="hero-stagger max-w-2xl text-base sm:text-lg text-[#A1A1AA] leading-relaxed">
              Твоя личная AI-караоке студия. Исполняй любимые песни, получай объективную оценку и совершенствуй своё исполнение.
            </p>

            <div className="hero-stagger flex flex-wrap items-center gap-3.5 pt-2">
              <Link
                href="/player/demo-neon-pulse"
                className="inline-flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] px-6 py-3.5 text-sm sm:text-base font-semibold text-white shadow-xl shadow-[#8B5CF6]/30 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[#EC4899]/40 active:scale-[0.98] cursor-pointer"
              >
                <Mic2 className="h-5 w-5" />
                <span>Начать петь</span>
              </Link>

              <Link
                href="/upload"
                className="inline-flex items-center gap-2.5 rounded-xl border border-white/15 bg-[#171724] px-6 py-3.5 text-sm sm:text-base font-semibold text-white transition-all duration-200 hover:border-[#38BDF8]/60 hover:bg-[#1E1E30] active:scale-[0.98] cursor-pointer"
              >
                <Upload className="h-5 w-5 text-[#38BDF8]" />
                <span>Загрузить песню</span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="relative rounded-3xl border border-white/10 bg-[#11111B]/90 p-3 shadow-2xl neon-glow-purple">
              <div className="relative h-72 sm:h-80 w-full overflow-hidden rounded-2xl bg-[#09090F] border border-white/5">
                <canvas ref={canvasRef} className="h-full w-full block" />
                <div className="pointer-events-none absolute inset-x-4 top-4 flex items-center justify-between">
                  <div className="flex items-center gap-2 rounded-lg bg-[#171724]/85 px-3 py-1.5 text-xs text-white border border-white/10 backdrop-blur-md">
                    <Radio className="h-3.5 w-3.5 text-[#22C55E]" />
                    <span>Студия готова · 48 kHz</span>
                  </div>
                  <div className="flex items-center gap-1.5 rounded-lg bg-[#171724]/85 px-3 py-1.5 text-xs font-mono text-[#38BDF8] border border-white/10 backdrop-blur-md">
                    <Activity className="h-3.5 w-3.5" />
                    <span>YIN F0 Engine</span>
                  </div>
                </div>

                <div className="pointer-events-none absolute inset-x-4 bottom-4 grid grid-cols-3 gap-2">
                  {[
                    { label: "Pitch", val: "40%" },
                    { label: "Timing", val: "25%" },
                    { label: "Stability", val: "15%" },
                  ].map((m) => (
                    <div
                      key={m.label}
                      className="rounded-xl border border-white/10 bg-[#171724]/85 px-3 py-2 backdrop-blur-md"
                    >
                      <p className="text-[10px] uppercase tracking-wider text-[#A1A1AA]">{m.label}</p>
                      <p className="font-mono text-sm font-semibold text-white">{m.val}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
