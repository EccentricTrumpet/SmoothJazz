import { loadUIOptions } from "./uiOptions";

type SoundKind = "card" | "bid" | "turn" | "trick" | "roundEnd";

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  gainPeak: number,
  type: OscillatorType = "sine"
): void {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * Play a subtle synthesized sound effect if soundEnabled is on in UI Options.
 */
export function playGameSound(kind: SoundKind): void {
  try {
    if (!loadUIOptions().soundEnabled) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    switch (kind) {
      case "card":
        playTone(ctx, 290, 0, 0.06, 0.06, "triangle");
        break;
      case "turn":
        playTone(ctx, 587.33, 0, 0.11, 0.055, "sine");
        break;
      case "bid":
        playTone(ctx, 523.25, 0, 0.1, 0.07, "triangle");
        playTone(ctx, 659.25, 0.09, 0.14, 0.07, "triangle");
        break;
      case "trick":
        playTone(ctx, 440, 0, 0.09, 0.06, "sine");
        playTone(ctx, 554.37, 0.07, 0.12, 0.06, "sine");
        break;
      case "roundEnd":
        playTone(ctx, 523.25, 0, 0.12, 0.07, "triangle");
        playTone(ctx, 659.25, 0.1, 0.12, 0.07, "triangle");
        playTone(ctx, 783.99, 0.2, 0.22, 0.08, "triangle");
        break;
    }
  } catch {
    // Gracefully ignore audio errors in restricted browsers / tests
  }
}
