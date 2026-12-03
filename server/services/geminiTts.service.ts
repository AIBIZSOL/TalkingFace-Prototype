import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import type { ChatMode, VoiceName } from '../../src/types/talkingFace.ts';
import { env, getGeminiApiKey } from '../config/env.ts';
import { MODE_CONFIGS } from '../config/modes.ts';

let cachedTtsClient: GoogleGenAI | null = null;
let cachedTtsKey: string | null = null;

function getTtsClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!cachedTtsClient || cachedTtsKey !== apiKey) {
    cachedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedTtsKey = apiKey;
  }
  return cachedTtsClient;
}

function wrapPcmAsWav(
  pcm: Buffer,
  sampleRate = 24000,
  channels = 1,
  bitDepth = 16,
): Buffer {
  const byteRate = (sampleRate * channels * bitDepth) / 8;
  const blockAlign = (channels * bitDepth) / 8;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitDepth, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

export async function synthesizeSpeechWav(
  text: string,
  mode: ChatMode,
  voiceName: VoiceName,
  outputFilename: string,
): Promise<{ diskPath: string; publicUrl: string }> {
  const ttsAi = getTtsClient();
  const modeCfg = MODE_CONFIGS[mode];

  const response = await ttsAi.models.generateContent({
    model: env.geminiTtsModel,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text,
            speechMetadata: {
              style: modeCfg.ttsStyle,
            },
          } as Record<string, unknown>,
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName,
          },
        },
      },
    },
  });

  const base64Audio =
    response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('Gemini TTS did not return audio data.');
  }

  const rawBuffer = Buffer.from(base64Audio, 'base64');
  const isWav = rawBuffer.subarray(0, 4).toString('ascii') === 'RIFF';
  const wavBuffer = isWav ? rawBuffer : wrapPcmAsWav(rawBuffer);

  const audioDir = path.resolve(env.storageDir, 'audio');
  await fs.mkdir(audioDir, { recursive: true });

  const safeFilename = path.basename(outputFilename);
  const diskPath = path.resolve(audioDir, safeFilename);
  if (!diskPath.startsWith(audioDir + path.sep)) {
    throw new Error('Invalid audio output path.');
  }

  await fs.writeFile(diskPath, wavBuffer);

  return {
    diskPath,
    publicUrl: `/media/audio/${safeFilename}`,
  };
}
