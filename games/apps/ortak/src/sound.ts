import { readJson, writeJson } from "@travelle/core";

const key = "ortak:sound:v1";
let enabled = readJson<boolean>(key) === true;
let audio: AudioContext | undefined;
export const soundOn = () => enabled;
export function toggleSound() {
  enabled = !enabled;
  writeJson(key, enabled);
  if (enabled) play("next");
  return enabled;
}
const notes = {
  key: [480],
  erase: [320],
  miss: [294, 392],
  pass: [392, 523],
  invalid: [196, 185],
  won: [523, 659, 784, 1047],
  lost: [392, 330, 262],
  next: [523, 784],
};
export function play(name: keyof typeof notes, turn = 1) {
  if (!enabled || !window.AudioContext) return;
  try {
    const ctx = (audio ??= new AudioContext());
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const short = name === "key" || name === "erase";
    // Move up a whole tone with each newly revealed clue.
    const pitch = name === "miss" || name === "pass" ? 2 ** ((turn - 1) / 6) : 1;
    notes[name].forEach((frequency, i) => {
      const source = ctx.createOscillator(),
        gain = ctx.createGain();
      const start = ctx.currentTime + 0.085 * i,
        end = start + (short ? 0.065 : 0.22);
      source.type = short ? "triangle" : "sine";
      source.frequency.setValueAtTime(frequency * pitch, start);
      if (short) source.frequency.exponentialRampToValueAtTime(frequency * 0.6, end);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(short ? 0.026 : 0.052, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      source.connect(gain).connect(ctx.destination);
      source.start(start);
      source.stop(end);
    });
  } catch {
    /* Audio may be unavailable even after a gesture. */
  }
}
