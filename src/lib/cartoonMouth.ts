import type { FaceRig } from './faceRig.ts';
import type { MouthPose } from './visemes.ts';

/**
 * Draws an anime-style mouth over a cartoon portrait.
 *
 * Cartoon skin is flat colour, so the drawn mouth can simply be covered with
 * a feathered patch of skin, and a new mouth drawn on top for each shape.
 */

export interface CartoonMouth {
  skin: string;
  line: string;
  /** Mouth size unit (half width of the drawn mouth at rest), pixels. */
  unit: number;
}

function sampleBox(
  data: ImageData,
  cx: number,
  cy: number,
  r: number,
  out: number[][],
): void {
  const x0 = Math.max(0, Math.round(cx - r));
  const y0 = Math.max(0, Math.round(cy - r));
  const x1 = Math.min(data.width - 1, Math.round(cx + r));
  const y1 = Math.min(data.height - 1, Math.round(cy + r));
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const i = (y * data.width + x) * 4;
      out.push([data.data[i], data.data[i + 1], data.data[i + 2]]);
    }
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

export function prepareCartoonMouth(rig: FaceRig): CartoonMouth {
  const unit = Math.max(rig.mouthHalfWidth * 0.85, rig.faceHalfWidth * 0.14);
  const ctx = rig.aligned.getContext('2d', { willReadFrequently: true })!;
  const data = ctx.getImageData(0, 0, rig.width, rig.height);

  // Skin: between the lower lip and the chin, and beside the mouth corners.
  const samples: number[][] = [];
  const r = Math.max(2, unit * 0.12);
  const chinMidY = (rig.lipBottomY + rig.chinY) / 2;
  sampleBox(data, rig.mouthCenterX, chinMidY, r, samples);
  sampleBox(data, rig.mouthCenterX - unit * 1.6, rig.lipLineY, r, samples);
  sampleBox(data, rig.mouthCenterX + unit * 1.6, rig.lipLineY, r, samples);
  const sr = median(samples.map((s) => s[0]));
  const sg = median(samples.map((s) => s[1]));
  const sb = median(samples.map((s) => s[2]));

  // Line colour: a darker, warmer version of the skin, like anime linework.
  const line = `rgb(${Math.round(sr * 0.35)}, ${Math.round(sg * 0.22)}, ${Math.round(sb * 0.2)})`;
  return { skin: `rgb(${sr}, ${sg}, ${sb})`, line, unit };
}

function mouthPath(ctx: CanvasRenderingContext2D, w: number, h: number, top: number, c: number) {
  ctx.beginPath();
  ctx.moveTo(-w, 0);
  ctx.bezierCurveTo(-w * c, (-top * 4) / 3, w * c, (-top * 4) / 3, w, 0);
  ctx.bezierCurveTo(w * c, (h * 4) / 3, -w * c, (h * 4) / 3, -w, 0);
  ctx.closePath();
}

/**
 * Draws one frame. With `overlay` false the untouched cartoon is shown (its
 * own closed mouth); with it true the drawn mouth replaces it.
 */
export function renderCartoonFrame(
  ctx: CanvasRenderingContext2D,
  rig: FaceRig,
  mouth: CartoonMouth,
  pose: MouthPose,
  overlay: boolean,
): void {
  ctx.clearRect(0, 0, rig.width, rig.height);
  ctx.drawImage(rig.source, 0, 0);
  if (!overlay) return;

  const U = mouth.unit;
  ctx.save();
  // Aligned (upright) coordinates, origin at the centre of the lip line.
  ctx.translate(rig.pivot.x, rig.pivot.y);
  ctx.rotate(rig.roll);
  ctx.translate(-rig.pivot.x, -rig.pivot.y);

  // 1. Cover the original mouth with skin.
  const lipCenterY = (rig.lipTopY + rig.lipBottomY) / 2;
  const ry = Math.max((rig.lipBottomY - rig.lipTopY) * 0.75 + U * 0.15, U * 0.5);
  ctx.save();
  ctx.filter = `blur(${Math.max(1, U * 0.18).toFixed(1)}px)`;
  ctx.fillStyle = mouth.skin;
  ctx.beginPath();
  ctx.ellipse(rig.mouthCenterX, lipCenterY, U * 1.4, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.translate(rig.mouthCenterX, rig.lipLineY);
  const w = pose.w * U;
  const h = pose.h * U;
  const top = pose.top * U;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = mouth.line;

  if (h < U * 0.06) {
    // 2a. Closed: a single soft line with a slight smile.
    ctx.lineWidth = Math.max(1.2, U * 0.075);
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.quadraticCurveTo(0, U * 0.08, w, 0);
    ctx.stroke();
  } else {
    // 2b. Open: dark interior, teeth, tongue, outline.
    mouthPath(ctx, w, h, top, pose.c);
    ctx.fillStyle = '#5b1f24';
    ctx.fill();

    ctx.save();
    mouthPath(ctx, w, h, top, pose.c);
    ctx.clip();
    if (pose.tongue > 0.02) {
      ctx.globalAlpha = Math.min(1, pose.tongue);
      ctx.fillStyle = '#d9727a';
      ctx.beginPath();
      ctx.ellipse(0, h * 0.95, w * 0.6, h * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (pose.teeth > 0.02) {
      ctx.globalAlpha = Math.min(1, pose.teeth);
      ctx.fillStyle = '#fbf8f3';
      ctx.fillRect(-w, -top - 2, w * 2, top + 2 + Math.max(h * 0.32, U * 0.1));
    }
    ctx.restore();

    ctx.lineWidth = Math.max(1.2, U * 0.07);
    mouthPath(ctx, w, h, top, pose.c);
    ctx.stroke();

    // A faint lower-lip mark, a common anime touch.
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = Math.max(1, U * 0.05);
    ctx.beginPath();
    ctx.moveTo(-w * 0.25, h + U * 0.22);
    ctx.lineTo(w * 0.25, h + U * 0.22);
    ctx.stroke();
  }
  ctx.restore();
}
