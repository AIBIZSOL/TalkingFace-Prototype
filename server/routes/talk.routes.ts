import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import {
  ALLOWED_MODES,
  type ChatTurn,
  type TalkRequest,
  type TalkResponse,
} from '../../src/types/talkingFace.ts';
import { generateChatReply } from '../services/geminiChat.service.ts';
import { synthesizeSpeechWav } from '../services/geminiTts.service.ts';
import { createLipSyncAdapter } from '../services/lipSync/lipSync.factory.ts';
import { sessionStore } from '../services/sessionStore.service.ts';

export const talkRouter = Router();
const lipSyncAdapter = createLipSyncAdapter();

const SESSION_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

talkRouter.post('/', async (req, res, next) => {
  try {
    const { sessionId, message, mode } = (req.body ?? {}) as Partial<TalkRequest>;

    if (!sessionId || !SESSION_ID_RE.test(sessionId)) {
      res.status(400).json({ error: 'Invalid session identifier.' });
      return;
    }

    const trimmed = typeof message === 'string' ? message.trim() : '';
    if (!trimmed || trimmed.length > 2000) {
      res.status(400).json({
        error: 'Message must be between 1 and 2000 characters.',
      });
      return;
    }

    if (!mode || !ALLOWED_MODES.includes(mode)) {
      res.status(400).json({ error: 'Mode must be "en" or "zh-TW".' });
      return;
    }

    const photoDiskPath = sessionStore.getPhotoDiskPath();
    if (!photoDiskPath) {
      res.status(400).json({ error: 'Please upload a portrait photo first.' });
      return;
    }

    const history = sessionStore.getHistory(sessionId);

    const chatStart = performance.now();
    const replyText = await generateChatReply(trimmed, mode, history);
    const chatMs = Math.round(performance.now() - chatStart);

    const turnId = randomUUID();
    const ttsStart = performance.now();
    const { diskPath: audioDiskPath, publicUrl: audioUrl } =
      await synthesizeSpeechWav(
        replyText,
        mode,
        sessionStore.getVoiceName(),
        `${turnId}.wav`,
      );
    const ttsMs = Math.round(performance.now() - ttsStart);

    const lipStart = performance.now();
    const { videoUrl } = await lipSyncAdapter.animate({
      photoDiskPath,
      audioDiskPath,
      outputFilename: `${turnId}.mp4`,
    });
    const lipSyncMs = Math.round(performance.now() - lipStart);

    const now = new Date().toISOString();
    const userTurn: ChatTurn = {
      id: randomUUID(),
      role: 'user',
      mode,
      text: trimmed,
      createdAt: now,
    };
    const assistantTurn: ChatTurn = {
      id: turnId,
      role: 'assistant',
      mode,
      text: replyText,
      audioUrl,
      videoUrl,
      createdAt: now,
    };

    sessionStore.appendTurns(sessionId, [userTurn, assistantTurn]);

    const payload: TalkResponse = {
      turn: assistantTurn,
      metrics: { chatMs, ttsMs, lipSyncMs },
    };

    res.json(payload);
  } catch (err) {
    next(err);
  }
});

talkRouter.delete('/:sessionId', (req, res) => {
  const { sessionId } = req.params;
  if (!SESSION_ID_RE.test(sessionId)) {
    res.status(400).json({ error: 'Invalid session identifier.' });
    return;
  }
  sessionStore.clearHistory(sessionId);
  res.status(204).send();
});
