import { GoogleGenAI, type Content } from '@google/genai';
import type { ChatMode, ChatTurn } from '../../src/types/talkingFace.ts';
import { env, getGeminiApiKey } from '../config/env.ts';
import { MODE_CONFIGS } from '../config/modes.ts';

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

export async function generateChatReply(
  userMessage: string,
  mode: ChatMode,
  history: ChatTurn[],
): Promise<string> {
  const ai = getAiClient();
  const modeCfg = MODE_CONFIGS[mode];

  const contents: Content[] = [
    ...history.map((turn) => ({
      role: turn.role === 'user' ? ('user' as const) : ('model' as const),
      parts: [{ text: turn.text }],
    })),
    {
      role: 'user',
      parts: [{ text: userMessage }],
    },
  ];

  const response = await ai.models.generateContent({
    model: env.geminiChatModel,
    contents,
    config: {
      systemInstruction: modeCfg.systemInstruction,
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('Gemini returned an empty reply.');
  }

  return text.replace(/[*_`#]/g, '').trim();
}
