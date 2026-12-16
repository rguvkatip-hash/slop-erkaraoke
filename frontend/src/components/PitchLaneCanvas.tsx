"use client";

import React, { useEffect, useRef } from "react";
import { MelodyNote } from "@/lib/types";
import { computeRms, detectPitchYin } from "@/lib/yin";

interface PitchTrailPoint {
  time: number;
  midi: number;
  hit: boolean;
  voiced: boolean;
}

interface HitSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

export default function PitchLaneCanvas({
  currentTime,
  liveHz,
  analyser = null,
  micSampleRate = 48000,
  micEnabled = false,
  referenceMelody,
  isPlaying,
  className = "",
}: {
  currentTime: number;
  liveHz?: number | null;
  analyser?: AnalyserNode | null;
  micSampleRate?: number;
  micEnabled?: boolean;
  referenceMelody: MelodyNote[];
  isPlaying: boolean;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trailRef = useRef<PitchTrailPoint[]>([]);
  const sparksRef = useRef<HitSpark[]>([]);
  const hitSegmentsRef = useRef<Set<number>>(new Set());
  const comboRef = useRef(0);
  const lastSongLenRef = useRef(0);

  // Live audio & timing refs for 60fps RAF loop
  const smoothTimeRef = useRef(currentTime);
  const lastFrameMsRef = useRef(0);
  const liveHzRef = useRef<number | null>(liveHz ?? null);
  const analyserRef = useRef<AnalyserNode | null>(analyser);
  const sampleRateRef = useRef<number>(micSampleRate);
  const micEnabledRef = useRef<boolean>(micEnabled);
  const isPlayingRef = useRef(isPlaying);
  const melodyRef = useRef<MelodyNote[]>(referenceMelody);
  const lastVisualMidiRef = useRef<number>(62);
  const timeDomainBufRef = useRef<Float32Array<ArrayBuffer> | null>(null);

  useEffect(() => {
    liveHzRef.current = liveHz ?? null;
  }, [liveHz]);

  useEffect(() => {
    analyserRef.current = analyser;
    sampleRateRef.current = micSampleRate || 48000;
    micEnabledRef.current = micEnabled;
    if (analyser && (!timeDomainBufRef.current || timeDomainBufRef.current.length !== analyser.fftSize)) {
      timeDomainBufRef.current = new Float32Array(analyser.fftSize);
    }
  }, [analyser, micSampleRate, micEnabled]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    melodyRef.current = referenceMelody;
    if (referenceMelody.length !== lastSongLenRef.current) {
      lastSongLenRef.current = referenceMelody.length;
      trailRef.current = [];
      sparksRef.current = [];
      hitSegmentsRef.current.clear();
      comboRef.current = 0;
      if (referenceMelody.length > 0) {
        lastVisualMidiRef.current = referenceMelody[0].midi;
      }
    }
  }, [referenceMelody]);

  useEffect(() => {
    if (Math.abs(currentTime - smoothTimeRef.current) > 0.35 || currentTime < 0.2) {
      smoothTimeRef.current = currentTime;
    }
    if (currentTime < 0.2) {
      trailRef.current = [];
      sparksRef.current = [];
      hitSegmentsRef.current.clear();
      comboRef.current = 0;
    }
  }, [currentTime]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let lastTrailPush = 0;
    let lastSparkPush = 0;

    const render = (nowMs: number) => {
      if (lastFrameMsRef.current === 0) lastFrameMsRef.current = nowMs;
      const dt = Math.min(0.1, (nowMs - lastFrameMsRef.current) / 1000);
      lastFrameMsRef.current = nowMs;

      if (isPlayingRef.current) {
        smoothTimeRef.current += dt;
      }

      const t = smoothTimeRef.current;
      const melody = melodyRef.current;

      // Read microphone directly inside RAF at 60 FPS for instant response (<16ms lag!)
      let hz = liveHzRef.current;
      let rms = 0;
      let confidence = 0;
      if (analyserRef.current && timeDomainBufRef.current) {
        analyserRef.current.getFloatTimeDomainData(timeDomainBufRef.current);
        rms = computeRms(timeDomainBufRef.current);
        if (rms > 0.005) {
          const res = detectPitchYin(timeDomainBufRef.current, sampleRateRef.current, 75, 1000, 0.22);
          if (res.f0 && res.confidence >= 0.35) {
            hz = res.f0;
            confidence = res.confidence;
          } else {
            hz = null;
          }
        } else {
          hz = null;
        }
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 720;
      const h = canvas.clientHeight || 200;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      let minMidi = 48;
      let maxMidi = 76;
      if (melody.length > 0) {
        let lo = 127;
        let hi = 0;
        for (let i = 0; i < melody.length; i++) {
          if (melody[i].midi < lo) lo = melody[i].midi;
          if (melody[i].midi > hi) hi = melody[i].midi;
        }
        minMidi = lo - 4;
        maxMidi = hi + 4;
        if (maxMidi - minMidi < 16) {
          minMidi -= 6;
          maxMidi += 6;
        }
      }

      const padY = 24;
      const span = Math.max(1, maxMidi - minMidi);
      const midiToY = (midi: number) => {
        const clamped = Math.max(minMidi, Math.min(maxMidi, midi));
        return h - padY - ((clamped - minMidi) / span) * (h - padY * 2);
      };

      // 1. Horizontal staff lines
      ctx.strokeStyle = "rgba(255, 255, 255, 0.10)";
      ctx.lineWidth = 1;
      for (let i = 0; i <= 8; i++) {
        const y = padY + (i / 8) * (h - padY * 2);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      const playheadX = w * 0.25;
      const secPast = 2.0;
      const secFuture = 6.0;
      const pxPerSec = (w - playheadX) / secFuture;
      const timeToX = (timeVal: number) => playheadX + (timeVal - t) * pxPerSec;

      const activeNoteIdx = melody.findIndex((n) => t >= n.start - 0.14 && t <= n.end + 0.14);
      const activeNote = activeNoteIdx >= 0 ? melody[activeNoteIdx] : null;

      let isVoiced = false;
      let isHit = false;
      let pitchHint = "";

      if (hz && hz > 0) {
        isVoiced = true;
        let rawMidi = 69 + 12 * Math.log2(hz / 440);
        // Fold octaves toward active note or center of range so cursor stays smoothly in staff
        const anchorMidi = activeNote ? activeNote.midi : lastVisualMidiRef.current;
        while (rawMidi - anchorMidi > 6) rawMidi -= 12;
        while (anchorMidi - rawMidi > 6) rawMidi += 12;

        // Smooth visual interpolation (zero jitter)
        const targetMidi = rawMidi;
        lastVisualMidiRef.current = lastVisualMidiRef.current * 0.4 + targetMidi * 0.6;

        if (activeNote) {
          const diff = rawMidi - activeNote.midi;
          if (Math.abs(diff) <= 1.5) {
            isHit = true;
            lastVisualMidiRef.current = activeNote.midi + diff * 0.25;
            if (isPlayingRef.current) {
              hitSegmentsRef.current.add(activeNoteIdx);
              if (nowMs - lastSparkPush > 55) {
                lastSparkPush = nowMs;
                comboRef.current += 1;
                const sy = midiToY(activeNote.midi);
                sparksRef.current.push({
                  x: playheadX,
                  y: sy + (Math.random() - 0.5) * 10,
                  vx: -1.6 - Math.random() * 2.2,
                  vy: (Math.random() - 0.5) * 3.0,
                  life: 1.0,
                  color: Math.random() > 0.4 ? "#22C55E" : "#38BDF8",
                });
              }
            }
          } else {
            comboRef.current = 0;
            pitchHint = diff > 0 ? "Ниже ↓" : "Выше ↑";
          }
        }
      } else {
        if (activeNote && isPlayingRef.current) {
          comboRef.current = 0;
        }
        // Keep ball ALWAYS visible on playhead: gently hold last pitch (or drift slightly toward center)
        const restAnchor = (minMidi + maxMidi) / 2;
        lastVisualMidiRef.current = lastVisualMidiRef.current * 0.992 + restAnchor * 0.008;
      }

      if (isPlayingRef.current && nowMs - lastTrailPush > 28) {
        lastTrailPush = nowMs;
        trailRef.current.push({
          time: t,
          midi: lastVisualMidiRef.current,
          hit: isHit,
          voiced: isVoiced,
        });
        trailRef.current = trailRef.current.filter((p) => t - p.time <= secPast + 0.35);
      }

      // 2. Target Note Bars
      for (let idx = 0; idx < melody.length; idx++) {
        const note = melody[idx];
        if (note.end < t - secPast || note.start > t + secFuture) continue;
        const x1 = timeToX(note.start);
        const x2 = timeToX(note.end);
        const barW = Math.max(16, x2 - x1);
        const barH = 18;
        const y = midiToY(note.midi) - barH / 2;
        const wasHit = hitSegmentsRef.current.has(idx);
        const isNow = idx === activeNoteIdx;

        ctx.beginPath();
        ctx.roundRect(x1, y, barW, barH, 9);
        ctx.fillStyle = isNow ? "rgba(139, 92, 246, 0.35)" : "rgba(148, 163, 184, 0.35)";
        ctx.strokeStyle = isNow ? "rgba(168, 85, 247, 0.9)" : "rgba(56, 189, 248, 0.4)";
        ctx.lineWidth = 1.3;
        ctx.fill();
        ctx.stroke();

        if (wasHit) {
          const fillEndX = Math.min(x1 + barW, Math.max(x1, playheadX));
          const fillW = fillEndX - x1;
          if (fillW > 2) {
            ctx.beginPath();
            ctx.roundRect(x1, y, fillW, barH, 9);
            const grad = ctx.createLinearGradient(x1, y, x1 + fillW, y);
            grad.addColorStop(0, "rgba(56, 189, 248, 0.92)");
            grad.addColorStop(1, "rgba(34, 197, 94, 0.95)");
            ctx.fillStyle = grad;
            ctx.fill();
          }
        }
      }

      // 3. Playhead Line
      ctx.beginPath();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.moveTo(playheadX, 8);
      ctx.lineTo(playheadX, h - 8);
      ctx.stroke();

      // 4. Continuous User Pitch Trail (stays visible, brighter when voiced)
      const trail = trailRef.current;
      if (trail.length > 1) {
        for (let i = 1; i < trail.length; i++) {
          const prev = trail[i - 1];
          const curr = trail[i];
          if (curr.time - prev.time > 0.35) continue;
          ctx.beginPath();
          ctx.strokeStyle = curr.hit
            ? "#22C55E"
            : curr.voiced
            ? "#38BDF8"
            : "rgba(161, 161, 170, 0.35)";
          ctx.lineWidth = curr.hit ? 4.5 : curr.voiced ? 3 : 1.5;
          ctx.lineCap = "round";
          ctx.moveTo(timeToX(prev.time), midiToY(prev.midi));
          ctx.lineTo(timeToX(curr.time), midiToY(curr.midi));
          ctx.stroke();
        }
      }

      // 5. Hit Sparks
      const nextSparks: HitSpark[] = [];
      for (const sp of sparksRef.current) {
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.life -= 0.04;
        if (sp.life > 0) {
          nextSparks.push(sp);
          ctx.globalAlpha = sp.life;
          ctx.fillStyle = sp.color;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      sparksRef.current = nextSparks;

      // 6. PERMANENT Live Pitch Cursor Ball on Playhead (NEVER disappears!)
      const cy = midiToY(lastVisualMidiRef.current);
      ctx.save();
      ctx.beginPath();
      const radius = isHit ? 9 : isVoiced ? 7.5 : 6;
      ctx.arc(playheadX, cy, radius, 0, Math.PI * 2);
      if (isHit) {
        ctx.fillStyle = "#22C55E";
        ctx.shadowColor = "#22C55E";
        ctx.shadowBlur = 16;
      } else if (isVoiced) {
        ctx.fillStyle = "#EC4899";
        ctx.shadowColor = "#EC4899";
        ctx.shadowBlur = 12;
      } else if (micEnabledRef.current || analyserRef.current) {
        ctx.fillStyle = "#38BDF8";
        ctx.shadowColor = "#38BDF8";
        ctx.shadowBlur = 6;
      } else {
        ctx.fillStyle = "rgba(161, 161, 170, 0.7)";
      }
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#FFFFFF";
      ctx.stroke();
      ctx.restore();

      // 7. Status / Combo Badge
      ctx.font = "bold 12px monospace";
      if (melody.length === 0) {
        ctx.fillStyle = "rgba(251, 191, 36, 0.9)";
        ctx.fillText("Нет нотной разметки (вставьте UltraStar .txt для начисления баллов)", 14, 18);
      } else if (isHit) {
        ctx.fillStyle = "#22C55E";
        ctx.fillText(`PERFECT! · ПОПАДАНИЕ ×${Math.max(1, comboRef.current)}`, 14, 18);
      } else if (pitchHint) {
        ctx.fillStyle = "#38BDF8";
        ctx.fillText(`Подсказка: ${pitchHint}`, 14, 18);
      } else if (!micEnabledRef.current && !analyserRef.current && confidence === 0) {
        ctx.fillStyle = "rgba(251, 191, 36, 0.9)";
        ctx.fillText("Включите микрофон сверху, чтобы управлять шариком голосом", 14, 18);
      } else {
        ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
        ctx.fillText("Pitch Lane · Попадайте в плашки нот", 14, 18);
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className={`relative w-full overflow-hidden rounded-2xl bg-[#09090F]/65 border border-white/10 ${className}`}>
      <canvas ref={canvasRef} className="block h-44 sm:h-52 w-full" />
    </div>
  );
}
