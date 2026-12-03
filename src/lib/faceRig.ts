import {
  FaceLandmarker,
  FilesetResolver,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';

/**
 * In-browser "talking mouth" for a still portrait.
 *
 * The face is located once with MediaPipe Face Landmarker. Each frame, the
 * lower face (lower lip, chin, jaw) is stretched downward by an amount that
 * follows the speech loudness, and the gap that opens between the lips is
 * filled with a dark mouth interior and a hint of upper teeth.
 */

const MEDIAPIPE_VERSION = '1.2.3';
const WASM_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

/** Longest side of the working canvas; larger photos are downscaled. */
const MAX_SIDE = 1024;

// MediaPipe face-mesh landmark indices.
const UPPER_INNER_LIP = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308];
const LOWER_INNER_LIP = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308];
// Jaw contour from the right mouth corner (291) round the chin to the left (61).
const JAW_CONTOUR = [
  291, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 61,
];
const EYE_A = 33;
const EYE_B = 263;
const MOUTH_A = 61;
const MOUTH_B = 291;
const CHIN = 152;
const OUTER_LIP_TOP = 0;
const OUTER_LIP_BOTTOM = 17;
const CHEEK_A = 58;
const CHEEK_B = 288;

interface Pt {
  x: number;
  y: number;
}

export interface FaceRig {
  width: number;
  height: number;
  /** The photo at working resolution. */
  source: HTMLCanvasElement;
  /** The photo rotated so the face is upright (roll removed) about `pivot`. */
  aligned: HTMLCanvasElement;
  roll: number;
  pivot: Pt;
  // Landmarks in aligned coordinates.
  upperInner: Pt[];
  lowerInner: Pt[];
  jaw: Pt[];
  mouthCenterX: number;
  mouthHalfWidth: number;
  /** Where the lips meet. */
  lipLineY: number;
  /** Top of the upper lip and bottom of the lower lip. */
  lipTopY: number;
  lipBottomY: number;
  chinY: number;
  /** Half the width of the lower face, cheek to cheek. */
  faceHalfWidth: number;
  /** Lip line: the top of the region that gets stretched. */
  top: number;
  /** Fixed bottom edge of the stretch (below the chin). */
  bottom: number;
  /** Largest lip gap, in pixels. */
  maxOpen: number;
  layer: HTMLCanvasElement;
  layerX: number;
  layerWidth: number;
}

let landmarkerPromise: Promise<FaceLandmarker> | null = null;

function getLandmarker(): Promise<FaceLandmarker> {
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      const fileset = await FilesetResolver.forVisionTasks(WASM_BASE);
      const create = (delegate: 'GPU' | 'CPU') =>
        FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate },
          runningMode: 'IMAGE',
          numFaces: 1,
        });
      try {
        return await create('GPU');
      } catch {
        return await create('CPU');
      }
    })();
    landmarkerPromise.catch(() => {
      landmarkerPromise = null;
    });
  }
  return landmarkerPromise;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load portrait image.'));
    img.src = url;
  });
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function rotateAbout(p: Pt, pivot: Pt, angle: number): Pt {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = p.x - pivot.x;
  const dy = p.y - pivot.y;
  return { x: pivot.x + dx * cos - dy * sin, y: pivot.y + dx * sin + dy * cos };
}

/** Builds a rig for the portrait, or returns null if no face is found. */
export async function buildFaceRig(photoUrl: string): Promise<FaceRig | null> {
  const [img, landmarker] = await Promise.all([loadImage(photoUrl), getLandmarker()]);

  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.round(img.naturalWidth * scale);
  const height = Math.round(img.naturalHeight * scale);
  const source = makeCanvas(width, height);
  source.getContext('2d')!.drawImage(img, 0, 0, width, height);

  const result = landmarker.detect(source);
  const lms: NormalizedLandmark[] | undefined = result.faceLandmarks[0];
  if (!lms || lms.length < 468) return null;

  const px = (i: number): Pt => ({ x: lms[i].x * width, y: lms[i].y * height });

  let eyeL = px(EYE_A);
  let eyeR = px(EYE_B);
  if (eyeR.x < eyeL.x) [eyeL, eyeR] = [eyeR, eyeL];
  const roll = Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x);

  const mA = px(MOUTH_A);
  const mB = px(MOUTH_B);
  const pivot = { x: (mA.x + mB.x) / 2, y: (mA.y + mB.y) / 2 };

  // Rotate the photo by -roll so the mouth is horizontal.
  const aligned = makeCanvas(width, height);
  const actx = aligned.getContext('2d')!;
  actx.translate(pivot.x, pivot.y);
  actx.rotate(-roll);
  actx.translate(-pivot.x, -pivot.y);
  actx.drawImage(source, 0, 0);

  const al = (i: number) => rotateAbout(px(i), pivot, -roll);
  const upperInner = UPPER_INNER_LIP.map(al);
  const lowerInner = LOWER_INNER_LIP.map(al);
  const jaw = JAW_CONTOUR.map(al);
  const chin = al(CHIN);
  const cornerA = al(MOUTH_A);
  const cornerB = al(MOUTH_B);

  const mouthHalfWidth = Math.abs(cornerB.x - cornerA.x) / 2;
  if (mouthHalfWidth < 4) return null;
  const mouthCenterX = (cornerA.x + cornerB.x) / 2;

  const top = Math.min(...lowerInner.map((p) => p.y));
  const chinDrop = Math.max(chin.y - top, mouthHalfWidth);
  const bottom = Math.min(height, chin.y + chinDrop * 0.6);

  const jawXs = jaw.map((p) => p.x);
  const pad = mouthHalfWidth * 0.3;
  const layerX = Math.max(0, Math.floor(Math.min(...jawXs) - pad));
  const layerRight = Math.min(width, Math.ceil(Math.max(...jawXs) + pad));
  const layerWidth = layerRight - layerX;
  if (layerWidth <= 0 || bottom - top < 4) return null;

  const lipLineY = (al(13).y + al(14).y) / 2;
  const faceHalfWidth = Math.abs(al(CHEEK_B).x - al(CHEEK_A).x) / 2;

  return {
    width,
    height,
    source,
    aligned,
    roll,
    pivot,
    upperInner,
    lowerInner,
    jaw,
    mouthCenterX,
    mouthHalfWidth,
    lipLineY,
    lipTopY: al(OUTER_LIP_TOP).y,
    lipBottomY: al(OUTER_LIP_BOTTOM).y,
    chinY: chin.y,
    faceHalfWidth,
    top,
    bottom,
    maxOpen: mouthHalfWidth * 0.55,
    layer: makeCanvas(layerWidth, bottom - top),
    layerX,
    layerWidth,
  };
}

/** How much a column at x opens: 1 under the mouth centre, 0 past the cheeks. */
function columnWeight(rig: FaceRig, x: number): number {
  const d = Math.abs(x - rig.mouthCenterX) / (rig.mouthHalfWidth * 1.35);
  if (d >= 1) return 0;
  return Math.pow(Math.cos((d * Math.PI) / 2), 1.2);
}

function mapY(rig: FaceRig, x: number, y: number, open: number): number {
  if (y <= rig.top) return y;
  const h = rig.bottom - rig.top;
  const o = open * columnWeight(rig, x);
  return rig.top + o + ((y - rig.top) * (h - o)) / h;
}

function tracePath(ctx: CanvasRenderingContext2D, pts: Pt[], dx = 0, dy = 0) {
  ctx.beginPath();
  pts.forEach((p, i) => {
    if (i === 0) ctx.moveTo(p.x + dx, p.y + dy);
    else ctx.lineTo(p.x + dx, p.y + dy);
  });
  ctx.closePath();
}

/**
 * Draws one frame onto `ctx`, a context sized rig.width × rig.height.
 * `openness` runs from 0 (closed) to 1 (fully open).
 */
export function renderFaceRig(
  ctx: CanvasRenderingContext2D,
  rig: FaceRig,
  openness: number,
): void {
  ctx.clearRect(0, 0, rig.width, rig.height);
  ctx.drawImage(rig.source, 0, 0);

  const open = Math.max(0, Math.min(1, openness)) * rig.maxOpen;
  if (open < 0.4) return;

  ctx.save();
  // Draw in aligned (upright) coordinates.
  ctx.translate(rig.pivot.x, rig.pivot.y);
  ctx.rotate(rig.roll);
  ctx.translate(-rig.pivot.x, -rig.pivot.y);

  const lowerMapped = rig.lowerInner.map((p) => ({ x: p.x, y: mapY(rig, p.x, p.y, open) }));

  // 1. Mouth interior between the upper lip and the dropped lower lip.
  const interior = [...rig.upperInner, ...[...lowerMapped].reverse()];
  const upperY = rig.upperInner.reduce((s, p) => s + p.y, 0) / rig.upperInner.length;
  const grad = ctx.createLinearGradient(0, upperY, 0, upperY + open);
  grad.addColorStop(0, '#2a0d10');
  grad.addColorStop(1, '#4a1a1e');
  ctx.save();
  tracePath(ctx, interior);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.clip();
  // Upper teeth: a soft pale band right under the upper lip.
  const teethH = Math.min(open * 0.4, rig.mouthHalfWidth * 0.16);
  const teeth = ctx.createLinearGradient(0, upperY - 2, 0, upperY + teethH);
  teeth.addColorStop(0, 'rgba(236, 230, 222, 0.92)');
  teeth.addColorStop(1, 'rgba(205, 196, 188, 0.75)');
  ctx.fillStyle = teeth;
  ctx.fillRect(
    rig.mouthCenterX - rig.mouthHalfWidth * 0.7,
    upperY - 4,
    rig.mouthHalfWidth * 1.4,
    teethH + 4,
  );
  ctx.restore();

  // 2. The lower face, stretched down column by column.
  const layer = rig.layer;
  const lctx = layer.getContext('2d')!;
  const h = rig.bottom - rig.top;
  lctx.globalCompositeOperation = 'source-over';
  lctx.filter = 'none';
  lctx.clearRect(0, 0, layer.width, layer.height);
  const step = 2;
  for (let x = rig.layerX; x < rig.layerX + rig.layerWidth; x += step) {
    const o = open * columnWeight(rig, x + step / 2);
    lctx.drawImage(rig.aligned, x, rig.top, step, h, x - rig.layerX, o, step + 0.75, h - o);
  }

  // Keep only the jaw region, with feathered edges.
  const maskPts = [
    ...lowerMapped,
    ...rig.jaw.map((p) => ({ x: p.x, y: mapY(rig, p.x, p.y, open) })),
  ];
  lctx.globalCompositeOperation = 'destination-in';
  lctx.filter = `blur(${Math.max(1, rig.mouthHalfWidth * 0.06).toFixed(1)}px)`;
  tracePath(lctx, maskPts, -rig.layerX, -rig.top);
  lctx.fillStyle = '#000';
  lctx.fill();
  lctx.filter = 'none';
  lctx.globalCompositeOperation = 'source-over';

  ctx.drawImage(layer, rig.layerX, rig.top);
  ctx.restore();
}
