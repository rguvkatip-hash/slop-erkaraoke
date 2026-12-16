"use client";

import React, { useEffect, useRef } from "react";
import { MelodyNote } from "@/lib/types";

interface PitchTrailPoint {
  time: number;
  midi: number;
  hit: boolean;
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
  referenceMelody,
  isPlaying,
  className = "",
}: {
  currentTime: number;
  liveHz: number | null;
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

  useEffect(() => {
    if (referenceMelody.length !== lastSongLenRef.current || currentTime < 0.2) {
      lastSongLenRef.current = referenceMelody.length;
      if (currentTime < 0.2) {
        trailRef.current = [];
        sparksRef.current = [];
        hitSegmentsRef.current.clear();
        comboRef.current = 0;
      }
    }
  }, [referenceMelody.length, currentTime]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 720;
    const h = canvas.clientHeight || 200;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Compute dynamic pitch range from referenceMelody if available
    let minMidi = 48;
    let maxMidi = 76;
    if (referenceMelody.length > 0) {
      const midis = referenceMelody.map((n) => n.midi);
      minMidi = Math.min(...midis) - 4;
      maxMidi = Math.max(...midis) + 4;
      if (maxMidi - minMidi < 16) {
        minMidi -= 6;
        maxMidi += 6;
      }
    }

    const padY = 24;
    const midiToY = (midi: number) => {
      const clamped = Math.max(minMidi, Math.min(maxMidi, midi));
      const norm = (clamped - minMidi) / Math.max(1, maxMidi - minMidi);
      return h - padY - norm * (h - padY * 2);
    };

    // 1. Horizontal staff lines
    ctx.strokeStyle = "rgba(255, 255, 255, 0.10)";
    ctx.lineWidth = 1;
    const linesCount = 8;
    for (let i = 0; i <= linesCount; i++) {
      const y = padY + (i / linesCount) * (h - padY * 2);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const playheadX = w * 0.25;
    const secPast = 2.0;
    const secFuture = 6.0;
    const pxPerSec = (w - playheadX) / secFuture;
    const timeToX = (t: number) => playheadX + (t - currentTime) * pxPerSec;

    let userMidi: number | null = null;
    let isHit = false;
    let pitchHint = "";

    const activeNoteIdx = referenceMelody.findIndex(
      (n) => currentTime >= n.start - 0.12 && currentTime <= n.end + 0.12
    );
    const activeNote = activeNoteIdx >= 0 ? referenceMelody[activeNoteIdx] : null;

    if (liveHz && liveHz > 0) {
      userMidi = 69 + 12 * Math.log2(liveHz / 440);
      if (activeNote) {
        // Fold octaves to nearest octave of reference note
        let foldedMidi = userMidi;
        while (foldedMidi - activeNote.midi > 6) foldedMidi -= 12;
        while (activeNote.midi - foldedMidi > 6) foldedMidi += 12;
        const diff = foldedMidi - activeNote.midi;

        if (Math.abs(diff) <= 1.35) {
          isHit = true;
          userMidi = activeNote.midi + diff * 0.35; // Snap visually toward bar like AllKaraoke!
          if (isPlaying) {
            hitSegmentsRef.current.add(activeNoteIdx);
            comboRef.current += 1;
            // Spawn hit sparks!
            const sy = midiToY(activeNote.midi);
            for (let s = 0; s < 2; s++) {
              sparksRef.current.push({
                x: playheadX,
                y: sy + (Math.random() - 0.5) * 10,
                vx: -1.5 - Math.random() * 2.5,
                vy: (Math.random() - 0.5) * 3.2,
                life: 1.0,
                color: Math.random() > 0.4 ? "#22C55E" : "#38BDF8",
              });
            }
          }
        } else {
          comboRef.current = 0;
          pitchHint = diff > 0 ? "Ниже ↓" : "Выше ↑";
          userMidi = foldedMidi;
        }
      }

      if (isPlaying) {
        trailRef.current.push({ time: currentTime, midi: userMidi, hit: isHit });
        trailRef.current = trailRef.current.filter((p) => currentTime - p.time <= secPast + 0.3);
      }
    } else if (activeNote && isPlaying) {
      comboRef.current = 0;
    }

    // 2. Draw Target Note Bars
    for (let idx = 0; idx < referenceMelody.length; idx++) {
      const note = referenceMelody[idx];
      if (note.end < currentTime - secPast || note.start > currentTime + secFuture) continue;
      const x1 = timeToX(note.start);
      const x2 = timeToX(note.end);
      const barW = Math.max(16, x2 - x1);
      const barH = 18;
      const y = midiToY(note.midi) - barH / 2;
      const wasHit = hitSegmentsRef.current.has(idx);
      const isNow = idx === activeNoteIdx;

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x1, y, barW, barH, 9);
      ctx.fillStyle = isNow ? "rgba(139, 92, 246, 0.35)" : "rgba(148, 163, 184, 0.35)";
      ctx.strokeStyle = isNow ? "rgba(168, 85, 247, 0.9)" : "rgba(56, 189, 248, 0.4)";
      ctx.lineWidth = 1.4;
      ctx.fill();
      ctx.stroke();

      // Progressive glowing fill if hit!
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
          ctx.shadowColor = "rgba(34, 197, 94, 0.7)";
          ctx.shadowBlur = 14;
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 3. Playhead Line
    ctx.beginPath();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.4)";
    ctx.lineWidth = 1.5;
    ctx.moveTo(playheadX, 8);
    ctx.lineTo(playheadX, h - 8);
    ctx.stroke();

    // 4. User Pitch Trail
    const trail = trailRef.current;
    if (trail.length > 1) {
      for (let i = 1; i < trail.length; i++) {
        const prev = trail[i - 1];
        const curr = trail[i];
        if (curr.time - prev.time > 0.35) continue;
        ctx.beginPath();
        ctx.strokeStyle = curr.hit ? "#22C55E" : "#38BDF8";
        ctx.lineWidth = curr.hit ? 5 : 3;
        ctx.lineCap = "round";
        ctx.moveTo(timeToX(prev.time), midiToY(prev.midi));
        ctx.lineTo(timeToX(curr.time), midiToY(curr.midi));
        ctx.stroke();
      }
    }

    // 5. Update & Draw Hit Sparks
    const nextSparks: HitSpark[] = [];
    for (const sp of sparksRef.current) {
      sp.x += sp.vx;
      sp.y += sp.vy;
      sp.life -= 0.06;
      if (sp.life > 0) {
        nextSparks.push(sp);
        ctx.save();
        ctx.globalAlpha = sp.life;
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    sparksRef.current = nextSparks;

    // 6. Live Pitch Cursor Dot
    if (userMidi !== null) {
      const cy = midiToY(userMidi);
      ctx.save();
      ctx.beginPath();
      ctx.arc(playheadX, cy, isHit ? 8 : 6.5, 0, Math.PI * 2);
      ctx.fillStyle = isHit ? "#22C55E" : "#EC4899";
      ctx.shadowColor = isHit ? "#22C55E" : "#EC4899";
      ctx.shadowBlur = isHit ? 18 : 10;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#FFFFFF";
      ctx.stroke();
      ctx.restore();
    }

    // 7. Status / Combo Badge inside canvas
    ctx.save();
    ctx.font = "bold 12px monospace";
    if (referenceMelody.length === 0) {
      ctx.fillStyle = "rgba(251, 191, 36, 0.9)";
      ctx.fillText("Нет нотной разметки (вставьте UltraStar .txt для начисления баллов)", 14, 18);
    } else if (isHit) {
      ctx.fillStyle = "#22C55E";
      ctx.fillText(`PERFECT! · ПОПАДАНИЕ ×${Math.max(1, Math.floor(comboRef.current / 2))}`, 14, 18);
    } else if (pitchHint) {
      ctx.fillStyle = "#38BDF8";
      ctx.fillText(`Подсказка: ${pitchHint}`, 14, 18);
    } else {
      ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
      ctx.fillText("Pitch Lane · Попадайте в плашки нот", 14, 18);
    }
    ctx.restore();
  }, [currentTime, liveHz, referenceMelody, isPlaying]);

  return (
    <div className={`relative w-full overflow-hidden rounded-2xl bg-[#09090F]/65 border border-white/10 ${className}`}>
      <canvas ref={canvasRef} className="block h-44 sm:h-52 w-full" />
    </div>
  );
}
