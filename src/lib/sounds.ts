/**
 * Ultra-lightweight Web Audio API synthesizer for Kova.
 * Zero external audio files, zero disk overhead, and strictly reserved for meaningful events
 * (splash boot, game launches, save backups, scan completion) — never noisy UI hover ticks.
 */

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  volume: number,
  type: OscillatorType = "sine",
  endFreq?: number
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }

  filter.type = "lowpass";
  filter.frequency.setValueAtTime(2400, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/** Warm, brief (~420ms) modern startup chime played on the launch splash screen. */
export function playSplashChime(enabled: boolean) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, 293.66, 0.0, 0.34, 0.065, "triangle"); // D4
  playTone(ctx, 440.0, 0.07, 0.36, 0.055, "sine"); // A4
  playTone(ctx, 587.33, 0.14, 0.42, 0.045, "sine"); // D5
}

/** Crisp console-inspired two-tone ignition sound when launching a game. */
export function playLaunchSound(enabled: boolean) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, 330.0, 0.0, 0.12, 0.08, "triangle", 440.0);
  playTone(ctx, 659.25, 0.075, 0.22, 0.065, "sine", 783.99);
}

/** Clean ascending confirmation chime when a save snapshot succeeds. */
export function playBackupSound(enabled: boolean) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, 523.25, 0.0, 0.11, 0.055, "sine"); // C5
  playTone(ctx, 659.25, 0.08, 0.16, 0.055, "sine"); // E5
}

/** Soft double-tick for scan / HLTB batch completion. */
export function playSuccessSound(enabled: boolean) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, 493.88, 0.0, 0.1, 0.045, "sine");
  playTone(ctx, 739.99, 0.08, 0.18, 0.05, "sine");
}
