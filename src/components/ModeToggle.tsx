import { Languages } from 'lucide-react';
import type { ChatMode } from '../types/talkingFace.ts';

interface ModeToggleProps {
  mode: ChatMode;
  onChange: (mode: ChatMode) => void;
  disabled?: boolean;
}

export function ModeToggle({ mode, onChange, disabled }: ModeToggleProps) {
  return (
    <div
      role="group"
      aria-label="Conversation language mode"
      className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-[#0B0F17] p-1"
    >
      <Languages className="ml-2 mr-1 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange('en')}
        aria-pressed={mode === 'en'}
        className={`min-h-[36px] whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 ${
          mode === 'en'
            ? 'bg-indigo-600 text-white'
            : 'text-slate-400 hover:text-slate-100'
        }`}
      >
        English
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange('zh-TW')}
        aria-pressed={mode === 'zh-TW'}
        className={`min-h-[36px] whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 ${
          mode === 'zh-TW'
            ? 'bg-emerald-600 text-white'
            : 'text-slate-400 hover:text-slate-100'
        }`}
      >
        繁體中文
      </button>
    </div>
  );
}
