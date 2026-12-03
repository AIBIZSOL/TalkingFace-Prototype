/**
 * Estimates mouth shapes (visemes) from the speech audio in real time.
 *
 * The audio is reduced to three numbers per frame:
 *  - energy: how loud it is (silence and closures like M/B/P → closed mouth)
 *  - hiss:   share of energy above ~3.5 kHz (S, SH, F, T, CH → teeth showing)
 *  - tone:   spectral centroid of the voiced range, which tracks vowel colour:
 *            low for rounded vowels (oo, oh), high for spread ones (ee, eh).
 *
 * It is a heuristic, not speech recognition, but it is fast, works on any
 * voice, and gives the mouth clearly different shapes for different sounds.
 */

export type Viseme = 'rest' | 'A' | 'E' | 'O' | 'S';

export interface SpeechFeatures {
  energy: number;
  hiss: number;
  centroid: number;
}

/** Mouth shape, in units of the mouth's half width. */
export interface MouthPose {
  /** Half width. */
  w: number;
  /** Depth below the lip line. */
  h: number;
  /** Height of the upper-lip arch above the lip line. */
  top: number;
  /** Roundness of the corners, 0 (pointed) to 1 (oval). */
  c: number;
  /** Visibility of upper teeth, 0 to 1. */
  teeth: number;
  /** Visibility of the tongue, 0 to 1. */
  tongue: number;
}

const POSES: Record<Viseme, MouthPose> = {
  rest: { w: 0.72, h: 0, top: 0, c: 0.6, teeth: 0, tongue: 0 },
  A: { w: 0.82, h: 0.95, top: 0.12, c: 0.72, teeth: 0.35, tongue: 1 },
  E: { w: 1.0, h: 0.42, top: 0.08, c: 0.45, teeth: 0.75, tongue: 0.3 },
  O: { w: 0.5, h: 0.78, top: 0.3, c: 1.0, teeth: 0, tongue: 0.5 },
  S: { w: 0.9, h: 0.24, top: 0.05, c: 0.5, teeth: 1, tongue: 0 },
};

export const REST_POSE: MouthPose = { ...POSES.rest };

const SILENCE = 0.07;

/** Reads features from an AnalyserNode (fftSize ≥ 1024 recommended). */
export function readSpeechFeatures(
  analyser: AnalyserNode,
  timeBuf: Uint8Array<ArrayBuffer>,
  freqBuf: Float32Array<ArrayBuffer>,
): SpeechFeatures {
  analyser.getByteTimeDomainData(timeBuf);
  let sum = 0;
  for (let i = 0; i < timeBuf.length; i += 1) {
    const v = (timeBuf[i] - 128) / 128;
    sum += v * v;
  }
  const energy = Math.min(1, Math.sqrt(sum / timeBuf.length) * 4.2);

  analyser.getFloatFrequencyData(freqBuf);
  const binHz = analyser.context.sampleRate / analyser.fftSize;
  let voiced = 0;
  let weighted = 0;
  let high = 0;
  let total = 0;
  for (let i = 1; i < freqBuf.length; i += 1) {
    const hz = i * binHz;
    if (hz < 120) continue;
    if (hz > 8000) break;
    const db = freqBuf[i];
    if (!Number.isFinite(db)) continue;
    const power = Math.pow(10, db / 10);
    total += power;
    if (hz >= 3500) high += power;
    if (hz <= 3200) {
      voiced += power;
      weighted += power * hz;
    }
  }
  return {
    energy,
    hiss: total > 0 ? high / total : 0,
    centroid: voiced > 0 ? weighted / voiced : 0,
  };
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

export class VisemeTracker {
  pose: MouthPose = { ...REST_POSE };
  private current: Viseme = 'rest';
  private candidate: Viseme = 'rest';
  private candidateFrames = 0;
  // Running statistics of the centroid, so any voice (low or high) adapts.
  private mean = 1100;
  private variance = 350 * 350;

  reset(): void {
    this.pose = { ...REST_POSE };
    this.current = 'rest';
    this.candidate = 'rest';
    this.candidateFrames = 0;
  }

  private classify(f: SpeechFeatures): Viseme {
    if (f.energy < SILENCE) return 'rest';
    if (f.hiss > 0.38) return 'S';

    const c = f.centroid;
    this.mean = lerp(this.mean, c, 0.03);
    this.variance = lerp(this.variance, (c - this.mean) ** 2, 0.03);
    const z = (c - this.mean) / Math.max(120, Math.sqrt(this.variance));
    if (z < -0.55) return 'O';
    if (z > 0.6) return 'E';
    return 'A';
  }

  /** Feed one frame (silence when `features` is null); returns the smoothed pose. */
  update(features: SpeechFeatures | null): MouthPose {
    const next = features ? this.classify(features) : 'rest';

    // A new shape must hold for two frames, except closing, which is instant
    // so that M/B/P closures read clearly.
    if (next === this.current || next === 'rest') {
      this.current = next;
      this.candidateFrames = 0;
    } else if (next === this.candidate) {
      this.candidateFrames += 1;
      if (this.candidateFrames >= 2) this.current = next;
    } else {
      this.candidate = next;
      this.candidateFrames = 1;
    }

    const target = { ...POSES[this.current] };
    if (this.current !== 'rest' && features) {
      // Louder speech opens the mouth wider.
      const amp = Math.min(1, Math.max(0.4, (features.energy - SILENCE) / 0.4));
      target.h *= amp;
    }

    const speed = target.h > this.pose.h ? 0.5 : 0.35;
    const p = this.pose;
    p.w = lerp(p.w, target.w, 0.35);
    p.h = lerp(p.h, target.h, speed);
    p.top = lerp(p.top, target.top, 0.35);
    p.c = lerp(p.c, target.c, 0.35);
    p.teeth = lerp(p.teeth, target.teeth, 0.4);
    p.tongue = lerp(p.tongue, target.tongue, 0.3);
    return p;
  }

  isAtRest(): boolean {
    return this.current === 'rest' && this.pose.h < 0.02;
  }
}
