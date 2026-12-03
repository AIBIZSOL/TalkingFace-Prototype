export type ChatMode = 'en' | 'zh-TW';

export type LipSyncProviderName = 'mock-audio' | 'sadtalker' | 'http-worker';

export type VoiceName = 'Kore' | 'Zephyr' | 'Puck' | 'Fenrir' | 'Charon';

export const ALLOWED_VOICES: readonly VoiceName[] = [
  'Kore',
  'Zephyr',
  'Puck',
  'Fenrir',
  'Charon',
];

export const ALLOWED_MODES: readonly ChatMode[] = ['en', 'zh-TW'];

export interface AvatarConfig {
  photoUrl: string | null;
  /** Anime-style version of the portrait, once generated. */
  cartoonUrl: string | null;
  voiceName: VoiceName;
  lipSyncProvider: LipSyncProviderName;
}

export interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  mode: ChatMode;
  text: string;
  audioUrl?: string;
  videoUrl?: string | null;
  createdAt: string;
}

export interface PipelineMetrics {
  chatMs: number;
  ttsMs: number;
  lipSyncMs: number;
}

export interface TalkRequest {
  sessionId: string;
  message: string;
  mode: ChatMode;
}

export interface TalkResponse {
  turn: ChatTurn;
  metrics: PipelineMetrics;
}
