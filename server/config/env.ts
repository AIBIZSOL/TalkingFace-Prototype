import path from 'node:path';
import dotenv from 'dotenv';
import type { LipSyncProviderName } from '../../src/types/talkingFace.ts';

dotenv.config();

const rawProvider = process.env.LIPSYNC_PROVIDER ?? 'mock-audio';
const lipSyncProvider: LipSyncProviderName =
  rawProvider === 'sadtalker' || rawProvider === 'http-worker'
    ? rawProvider
    : 'mock-audio';

export const env = {
  port: 3000,
  nodeEnv: process.env.NODE_ENV ?? 'development',
  geminiChatModel: 'gemini-4-hydrogen',
  geminiTtsModel: 'gemini-3.8-flash-lite-tts',
  geminiImageModel: process.env.GEMINI_IMAGE_MODEL ?? 'gemini-3.1-flash-image',
  lipSyncProvider,
  sadTalkerPython: process.env.SADTALKER_PYTHON ?? 'python',
  sadTalkerScript: process.env.SADTALKER_SCRIPT ?? './SadTalker/inference.py',
  lipSyncWorkerUrl: process.env.LIPSYNC_WORKER_URL ?? '',
  storageDir: path.resolve(process.cwd(), 'storage'),
};

export function getGeminiApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your key in Settings > Secrets.',
    );
  }
  return key;
}
