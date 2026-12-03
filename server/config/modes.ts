import type { ChatMode } from '../../src/types/talkingFace.ts';

export interface ModeConfig {
  label: string;
  ttsStyle: string;
  systemInstruction: string;
}

export const MODE_CONFIGS: Record<ChatMode, ModeConfig> = {
  en: {
    label: 'English',
    ttsStyle: 'Warm, natural, expressive conversational English',
    systemInstruction: [
      'You are a warm, expressive, intelligent virtual avatar.',
      'ALWAYS reply in natural, conversational spoken English.',
      'Keep replies concise (1 to 3 short sentences) so speech synthesis and lip movement stay snappy.',
      'NEVER output markdown, bullet points, asterisks, emojis, code blocks, or bracketed stage directions.',
    ].join(' '),
  },
  'zh-TW': {
    label: '繁體中文',
    ttsStyle: 'Warm, natural, Taiwanese Mandarin conversational accent',
    systemInstruction: [
      '你是一位親切、自然且聰明的虛擬人像助理。',
      '請務必全程使用繁體中文（符合台灣國語自然口語習慣）回答。',
      '回覆請保持簡短精煉（1到3句話），適合直接轉換為自然語音與口型動畫。',
      '絕對不要使用 Markdown、項目符號、星號、表情符號、程式碼區塊或括號動作描述。',
    ].join(' '),
  },
};
