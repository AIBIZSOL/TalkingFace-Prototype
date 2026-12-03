import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Router, type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import { ALLOWED_VOICES, type VoiceName } from '../../src/types/talkingFace.ts';
import { env } from '../config/env.ts';
import { generateCartoonPortrait } from '../services/geminiCartoon.service.ts';
import { sessionStore } from '../services/sessionStore.service.ts';

const uploadDir = path.resolve(env.storageDir, 'uploads');
await fs.mkdir(uploadDir, { recursive: true });

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const ext = MIME_TO_EXT[file.mimetype] ?? '.jpg';
      cb(null, `avatar_${randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype in MIME_TO_EXT) {
      cb(null, true);
    } else {
      cb(new Error('Please upload a JPG, PNG, or WebP portrait image.'));
    }
  },
});

export const avatarRouter = Router();

avatarRouter.get('/', (_req, res) => {
  res.json(sessionStore.getAvatarConfig());
});

avatarRouter.post(
  '/photo',
  (req: Request, res: Response, next: NextFunction) => {
    upload.single('photo')(req, res, (err) => {
      if (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Photo upload failed.',
        });
        return;
      }
      next();
    });
  },
  async (req, res, next) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'No portrait photo provided.' });
        return;
      }
      const publicUrl = `/media/uploads/${req.file.filename}`;
      const config = await sessionStore.setPhoto(req.file.path, publicUrl);
      res.json(config);
    } catch (err) {
      next(err);
    }
  },
);

let cartoonJob: Promise<unknown> | null = null;

avatarRouter.post('/cartoon', async (_req, res, next) => {
  try {
    const photoPath = sessionStore.getPhotoDiskPath();
    if (!photoPath) {
      res.status(400).json({ error: 'Upload a portrait photo first.' });
      return;
    }
    if (cartoonJob) {
      res.status(409).json({ error: 'A cartoon is already being generated.' });
      return;
    }
    const job = generateCartoonPortrait(photoPath);
    cartoonJob = job;
    try {
      const { filename } = await job;
      // Ignore the result if a different photo was uploaded meanwhile.
      if (sessionStore.getPhotoDiskPath() === photoPath) {
        await sessionStore.setCartoon(filename);
      }
    } finally {
      cartoonJob = null;
    }
    res.json(sessionStore.getAvatarConfig());
  } catch (err) {
    next(err);
  }
});

avatarRouter.patch('/config', async (req, res, next) => {
  try {
    const { voiceName } = (req.body ?? {}) as { voiceName?: VoiceName };
    if (!voiceName || !ALLOWED_VOICES.includes(voiceName)) {
      res.status(400).json({ error: 'Please select a valid voice.' });
      return;
    }
    const config = await sessionStore.setVoice(voiceName);
    res.json(config);
  } catch (err) {
    next(err);
  }
});
