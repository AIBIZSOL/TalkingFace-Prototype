import { Mic, MicOff, Play, Send, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  ChatMode,
  ChatTurn,
  PipelineMetrics,
} from '../types/talkingFace.ts';
import { ModeToggle } from './ModeToggle.tsx';

interface ChatPanelProps {
  mode: ChatMode;
  onModeChange: (mode: ChatMode) => void;
  turns: ChatTurn[];
  isSending: boolean;
  disabled: boolean;
  lastMetrics: PipelineMetrics | null;
  onSend: (message: string) => Promise<void>;
  onReplayTurn: (turn: ChatTurn) => void;
  onReset: () => Promise<void>;
}

const STARTER_PROMPTS: Record<ChatMode, string[]> = {
  en: [
    'Introduce yourself in two sentences.',
    'Give me a calm 15-second morning pep talk.',
    'Explain how switching to Traditional Chinese works.',
  ],
  'zh-TW': [
    '請用兩句話親切地介紹你自己。',
    '給我一段簡短溫暖的早安鼓勵。',
    '用台灣口語聊聊今天的天氣與心情。',
  ],
};

export function ChatPanel({
  mode,
  onModeChange,
  turns,
  isSending,
  disabled,
  lastMetrics,
  onSend,
  onReplayTurn,
  onReset,
}: ChatPanelProps) {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || isSending || disabled) return;
    const text = input.trim();
    setInput('');
    setMicError(null);
    await onSend(text);
  }

  function handleVoiceInput() {
    setMicError(null);
    type SpeechRecognitionCtor = new () => {
      lang: string;
      interimResults: boolean;
      onresult: ((event: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
      onend: (() => void) | null;
      onerror: (() => void) | null;
      start: () => void;
    };

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechRecognition = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setMicError(
        mode === 'zh-TW'
          ? '此瀏覽器不支援語音輸入，請直接輸入文字。'
          : 'Voice dictation is not supported in this browser.',
      );
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = mode === 'zh-TW' ? 'cmn-Hant-TW' : 'en-US';
    recognition.interimResults = false;

    setListening(true);
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onend = () => setListening(false);
    recognition.onerror = () => {
      setListening(false);
      setMicError(
        mode === 'zh-TW'
          ? '無法存取麥克風，請確認瀏覽器權限。'
          : 'Microphone access failed. Check browser permissions.',
      );
    };
    recognition.start();
  }

  return (
    <div className="flex h-[680px] flex-col rounded-2xl border border-slate-800 bg-[#111827]">
      {/* Toolbar Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-white">
            {mode === 'zh-TW' ? '雙語對話工作區' : 'Bilingual Conversation'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {mode === 'zh-TW' ? '目前模式：繁體中文' : 'Active mode: English'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <ModeToggle mode={mode} onChange={onModeChange} disabled={isSending} />
          <button
            type="button"
            onClick={() => void onReset()}
            disabled={isSending || turns.length === 0}
            className="inline-flex min-h-[38px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-400 transition-colors duration-150 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {mode === 'zh-TW' ? '清除' : 'Clear'}
          </button>
        </div>
      </div>

      {/* Transcript Area */}
      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {turns.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <p className="max-w-md text-sm leading-relaxed text-slate-400">
              {disabled
                ? mode === 'zh-TW'
                  ? '請先在左側上傳一張正面人像照片，即可開始雙語語音對話。'
                  : 'Upload a portrait photo on the left to start speaking in English or Traditional Chinese.'
                : mode === 'zh-TW'
                  ? '人像已就緒。可直接輸入訊息、使用麥克風，或點選下方範例開始：'
                  : 'Your portrait is ready. Type a message, use the microphone, or try a prompt:'}
            </p>

            {!disabled && (
              <div className="mt-5 flex max-w-lg flex-wrap justify-center gap-2">
                {STARTER_PROMPTS[mode].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={isSending}
                    onClick={() => void onSend(prompt)}
                    className="rounded-xl border border-slate-700/80 bg-[#0B0F17] px-3.5 py-2 text-left text-xs text-slate-300 transition-colors duration-150 hover:border-indigo-500/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          turns.map((turn) => (
            <div
              key={turn.id}
              className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  turn.role === 'user'
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-800 bg-[#0B0F17] text-slate-100'
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between gap-4 text-xs opacity-70">
                  <span>
                    {turn.role === 'user'
                      ? mode === 'zh-TW'
                        ? '你'
                        : 'You'
                      : mode === 'zh-TW'
                        ? '虛擬人像'
                        : 'Avatar'}{' '}
                    · {turn.mode === 'zh-TW' ? '繁體中文' : 'English'}
                  </span>

                  {turn.role === 'assistant' && turn.audioUrl && (
                    <button
                      type="button"
                      onClick={() => onReplayTurn(turn)}
                      aria-label="Replay this turn"
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-indigo-300 transition-colors hover:bg-slate-800 hover:text-white"
                    >
                      <Play className="h-3 w-3" aria-hidden="true" />
                      {mode === 'zh-TW' ? '播放' : 'Play'}
                    </button>
                  )}
                </div>
                <p>{turn.text}</p>
              </div>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {/* Inline Mic Error */}
      {micError && (
        <div className="border-t border-rose-500/30 bg-rose-950/40 px-5 py-2 text-xs text-rose-200">
          {micError}
        </div>
      )}

      {/* Tabular Timing Breakdown */}
      {lastMetrics && (
        <div className="border-t border-slate-800/80 px-5 py-2 font-mono text-xs text-slate-400 tabular-nums">
          LLM {lastMetrics.chatMs} ms · TTS {lastMetrics.ttsMs} ms · LipSync{' '}
          {lastMetrics.lipSyncMs} ms
        </div>
      )}

      {/* Input Bar */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex items-center gap-2.5 border-t border-slate-800 p-4"
      >
        <button
          type="button"
          disabled={disabled || isSending}
          onClick={handleVoiceInput}
          aria-label={mode === 'zh-TW' ? '語音輸入' : 'Dictate message'}
          title={mode === 'zh-TW' ? '語音輸入' : 'Dictate message'}
          className={`inline-flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-xl transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 ${
            listening
              ? 'bg-rose-600 text-white'
              : 'border border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700'
          }`}
        >
          {listening ? (
            <MicOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Mic className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        <input
          type="text"
          value={input}
          disabled={disabled || isSending}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            disabled
              ? mode === 'zh-TW'
                ? '請先上傳人像照片...'
                : 'Upload a portrait photo first...'
              : mode === 'zh-TW'
                ? '輸入繁體中文訊息...'
                : 'Type a message in English...'
          }
          className="min-h-[42px] flex-1 rounded-xl border border-slate-700 bg-[#0B0F17] px-4 py-2 text-sm text-white placeholder-slate-500 outline-none transition-colors focus:border-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
        />

        <button
          type="submit"
          disabled={disabled || isSending || !input.trim()}
          className="inline-flex min-h-[42px] whitespace-nowrap shrink-0 items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          {isSending
            ? mode === 'zh-TW'
              ? '生成中...'
              : 'Speaking...'
            : mode === 'zh-TW'
              ? '傳送'
              : 'Send'}
        </button>
      </form>
    </div>
  );
}
