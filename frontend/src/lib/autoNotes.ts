import { MelodyNote } from "./types";
import { computeRms, detectPitchYin } from "./yin";

/**
 * Automatically extracts singing note bars (MelodyNote[]) from a decoded AudioBuffer
 * using frame-by-frame YIN fundamental frequency estimation and note segmentation.
 */
export function extractNotesFromAudioBuffer(buffer: AudioBuffer): MelodyNote[] {
  const sampleRate = buffer.sampleRate;
  const channel = buffer.getChannelData(0);
  const frameSize = 2048;
  const hopSize = Math.floor(sampleRate * 0.08); // ~80ms hop

  const rawFrames: Array<{ time: number; midi: number | null }> = [];
  const slice = new Float32Array(frameSize);

  for (let i = 0; i + frameSize < channel.length; i += hopSize) {
    slice.set(channel.subarray(i, i + frameSize));
    const rms = computeRms(slice);
    const t = i / sampleRate;
    if (rms < 0.02) {
      rawFrames.push({ time: t, midi: null });
      continue;
    }
    const { f0, confidence } = detectPitchYin(slice, sampleRate, 85, 900, 0.16);
    if (f0 && confidence >= 0.55) {
      const midi = Math.round(69 + 12 * Math.log2(f0 / 440));
      rawFrames.push({ time: t, midi });
    } else {
      rawFrames.push({ time: t, midi: null });
    }
  }

  // Group consecutive frames with same/close MIDI into clean note bars
  const notes: MelodyNote[] = [];
  let currentStart = -1;
  let currentMidi = -1;
  let lastTime = 0;

  for (const f of rawFrames) {
    if (f.midi === null) {
      if (currentStart >= 0 && lastTime - currentStart >= 0.14) {
        notes.push({
          start: Math.round(currentStart * 100) / 100,
          end: Math.round((lastTime + 0.08) * 100) / 100,
          midi: currentMidi,
          hz: Math.round(440 * Math.pow(2, (currentMidi - 69) / 12) * 100) / 100,
        });
      }
      currentStart = -1;
      currentMidi = -1;
    } else if (currentStart < 0) {
      currentStart = f.time;
      currentMidi = f.midi;
      lastTime = f.time;
    } else if (Math.abs(f.midi - currentMidi) <= 1) {
      lastTime = f.time;
    } else {
      if (lastTime - currentStart >= 0.14) {
        notes.push({
          start: Math.round(currentStart * 100) / 100,
          end: Math.round((lastTime + 0.08) * 100) / 100,
          midi: currentMidi,
          hz: Math.round(440 * Math.pow(2, (currentMidi - 69) / 12) * 100) / 100,
        });
      }
      currentStart = f.time;
      currentMidi = f.midi;
      lastTime = f.time;
    }
  }

  if (currentStart >= 0 && lastTime - currentStart >= 0.14) {
    notes.push({
      start: Math.round(currentStart * 100) / 100,
      end: Math.round((lastTime + 0.08) * 100) / 100,
      midi: currentMidi,
      hz: Math.round(440 * Math.pow(2, (currentMidi - 69) / 12) * 100) / 100,
    });
  }

  return notes;
}
