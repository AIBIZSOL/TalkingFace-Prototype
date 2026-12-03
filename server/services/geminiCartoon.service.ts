import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { env, getGeminiApiKey } from '../config/env.ts';

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | null = null;

function getClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedKey = apiKey;
  }
  return cachedClient;
}

const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const MIME_TO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};

// The style is described by its traits rather than by naming an artist or
// studio: image models often refuse named-artist prompts, and traits steer
// the look more reliably anyway.
const CARTOON_PROMPT = `Redraw the person in this photo as a hand-drawn Japanese anime character, in the look of a classic 1980s–90s Japanese animated feature film blended with modern manga.

Style:
- Clean, soft, slightly warm linework; gentle two-tone cel shading.
- Warm, natural, slightly desaturated palette; soft painterly watercolor background (sky, light clouds or greenery), kept simple and out of focus.
- Expressive anime eyes with highlights, simplified nose, soft rosy cheeks.

Keep the person recognizable: same face shape, hairstyle and hair color, skin tone, eye color, glasses or accessories, and clothing.

Composition (important, the image will be animated):
- Front-facing head-and-shoulders portrait, same pose and framing as the photo, looking at the viewer, face centered and fully visible.
- Calm, friendly, neutral expression with the MOUTH CLOSED and the lips relaxed and together; a small simple anime mouth.
- Flat, even skin coloring around the mouth and chin (no hair, hands or objects covering the lower face).
- No text, no captions, no signature, no watermark, no border.`;

export async function generateCartoonPortrait(
  photoDiskPath: string,
): Promise<{ filename: string; diskPath: string }> {
  const ext = path.extname(photoDiskPath).toLowerCase();
  const mimeType = EXT_TO_MIME[ext] ?? 'image/jpeg';
  const photo = await fs.readFile(photoDiskPath);

  const response = await getClient().models.generateContent({
    model: env.geminiImageModel,
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType, data: photo.toString('base64') } },
          { text: CARTOON_PROMPT },
        ],
      },
    ],
    config: {
      responseModalities: ['IMAGE', 'TEXT'],
      imageConfig: { aspectRatio: '3:4' },
    },
  });

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const imagePart = parts.find((p) => p.inlineData?.data);
  if (!imagePart?.inlineData?.data) {
    const reason =
      response.candidates?.[0]?.finishReason ??
      response.promptFeedback?.blockReason ??
      'no image returned';
    const note = parts.find((p) => p.text)?.text;
    throw new Error(
      `Cartoon conversion failed (${reason})${note ? `: ${note.slice(0, 200)}` : ''}`,
    );
  }

  const outExt = MIME_TO_EXT[imagePart.inlineData.mimeType ?? ''] ?? '.png';
  const uploadsDir = path.resolve(env.storageDir, 'uploads');
  await fs.mkdir(uploadsDir, { recursive: true });
  const filename = `cartoon_${randomUUID()}${outExt}`;
  const diskPath = path.resolve(uploadsDir, filename);
  await fs.writeFile(diskPath, Buffer.from(imagePart.inlineData.data, 'base64'));
  return { filename, diskPath };
}
