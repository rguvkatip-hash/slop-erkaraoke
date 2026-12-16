/**
 * Browser-side YIN Pitch Detector & Web Audio Backing Synth Engine.
 * Provides real-time F0 (Hz) estimation, note name mapping, and local vocal analysis fallback.
 */

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function hzToNoteName(hz: number): string {
  if (!hz || hz <= 0) return "—";
  const midi = Math.round(69 + 12 * Math.log2(hz / 440));
  const octave = Math.floor(midi / 12) - 1;
  const note = NOTE_NAMES[((midi % 12) + 12) % 12];
  return `${note}${octave}`;
}

export function computeRms(buffer: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) {
    sum += buffer[i] * buffer[i];
  }
  return Math.sqrt(sum / buffer.length);
}

export function detectPitchYin(
  buffer: Float32Array,
  sampleRate: number,
  fmin = 75,
  fmax = 1000,
  threshold = 0.15
): { f0: number | null; confidence: number } {
  const n = buffer.length;
  if (n < 128 || sampleRate <= 0) return { f0: null, confidence: 0 };

  const minTau = Math.max(2, Math.floor(sampleRate / fmax));
  const maxTau = Math.min(Math.floor(n / 2), Math.floor(sampleRate / fmin));
  if (maxTau <= minTau) return { f0: null, confidence: 0 };

  const diff = new Float32Array(maxTau + 1);
  const half = Math.floor(n / 2);

  for (let tau = 1; tau <= maxTau; tau++) {
    let acc = 0;
    for (let i = 0; i < half; i++) {
      const d = buffer[i] - buffer[i + tau];
      acc += d * d;
    }
    diff[tau] = acc;
  }

  const cmndf = new Float32Array(maxTau + 1);
  cmndf[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    runningSum += diff[tau];
    cmndf[tau] = runningSum > 1e-9 ? (diff[tau] * tau) / runningSum : 1;
  }

  let tauEst = -1;
  for (let tau = minTau; tau <= maxTau; tau++) {
    if (cmndf[tau] < threshold) {
      while (tau + 1 <= maxTau && cmndf[tau + 1] < cmndf[tau]) {
        tau++;
      }
      tauEst = tau;
      break;
    }
  }

  if (tauEst === -1) {
    let bestTau = minTau;
    for (let tau = minTau + 1; tau <= maxTau; tau++) {
      if (cmndf[tau] < cmndf[bestTau]) bestTau = tau;
    }
    if (cmndf[bestTau] > 0.42) return { f0: null, confidence: 0 };
    tauEst = bestTau;
  }

  let betterTau = tauEst;
  if (tauEst >= 1 && tauEst < maxTau) {
    const s0 = cmndf[tauEst - 1];
    const s1 = cmndf[tauEst];
    const s2 = cmndf[tauEst + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) > 1e-9) {
      betterTau = tauEst + (s2 - s0) / denom;
    }
  }

  if (betterTau <= 0) return { f0: null, confidence: 0 };
  const f0 = Math.round((sampleRate / betterTau) * 100) / 100;
  const confidence = Math.max(0, Math.min(1, 1 - cmndf[tauEst]));
  return { f0, confidence: Math.round(confidence * 1000) / 1000 };
}

/**
 * Simple Web Audio API Backing Synth for catalog demo tracks so users can sing
 * immediately with a real audible melody guide and rhythm pulse.
 */
export class DemoSynthPlayer {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private activeOscs: OscillatorNode[] = [];

  ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = 0.28;
      this.gainNode.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  setVolume(vol: number) {
    if (this.gainNode) {
      this.gainNode.gain.setTargetAtTime(Math.max(0, Math.min(1, vol)) * 0.35, this.ctx!.currentTime, 0.03);
    }
  }

  playNote(midi: number, durationSec: number, semitoneShift = 0) {
    const ctx = this.ensureContext();
    if (!this.gainNode) return;
    const hz = 440 * Math.pow(2, (midi + semitoneShift - 69) / 12);

    const osc = ctx.createOscillator();
    const pad = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = "triangle";
    osc.frequency.value = hz;

    pad.type = "sine";
    pad.frequency.value = hz * 0.5;

    const now = ctx.currentTime;
    env.gain.setValueAtTime(0.001, now);
    env.gain.exponentialRampToValueAtTime(0.45, now + 0.05);
    env.gain.exponentialRampToValueAtTime(0.001, now + Math.max(0.15, durationSec));

    osc.connect(env);
    pad.connect(env);
    env.connect(this.gainNode);

    osc.start(now);
    pad.start(now);
    osc.stop(now + Math.max(0.18, durationSec));
    pad.stop(now + Math.max(0.18, durationSec));

    this.activeOscs.push(osc, pad);
    osc.onended = () => {
      this.activeOscs = this.activeOscs.filter((o) => o !== osc && o !== pad);
    };
  }

  stopAll() {
    for (const o of this.activeOscs) {
      try {
        o.stop();
      } catch {
        // ignore
      }
    }
    this.activeOscs = [];
  }
}
