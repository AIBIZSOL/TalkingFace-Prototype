import { Upload, Volume2 } from 'lucide-react';
import { useRef, useState } from 'react';
import type { AvatarConfig, ChatMode, VoiceName } from '../types/talkingFace.ts';

const VOICES: { name: VoiceName; label: string }[] = [
  { name: 'Kore', label: 'Kore · Balanced Female' },
  { name: 'Zephyr', label: 'Zephyr · Bright & Clear' },
  { name: 'Puck', label: 'Puck · Expressive Male' },
  { name: 'Fenrir', label: 'Fenrir · Deep Male' },
  { name: 'Charon', label: 'Charon · Calm Baritone' },
];

interface AvatarConfiguratorProps {
  config: AvatarConfig;
  mode: ChatMode;
  onUploadPhoto: (file: File) => Promise<void>;
  onChangeVoice: (voice: VoiceName) => Promise<void>;
}

export function AvatarConfigurator({
  config,
  mode,
  onUploadPhoto,
  onChangeVoice,
}: AvatarConfiguratorProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await onUploadPhoto(file);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  const uploadLabel = uploading
    ? mode === 'zh-TW'
      ? '上傳中...'
      : 'Uploading...'
    : config.photoUrl
      ? mode === 'zh-TW'
        ? '更換人像照片'
        : 'Change Photo'
      : mode === 'zh-TW'
        ? '上傳人像照片'
        : 'Upload Portrait';

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#111827] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
          className="hidden"
          aria-label="Upload portrait photo"
        />

        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="inline-flex min-h-[40px] whitespace-nowrap shrink-0 items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2 text-sm font-medium text-slate-100 transition-colors duration-150 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Upload className="h-4 w-4 text-indigo-400" aria-hidden="true" />
          {uploadLabel}
        </button>

        <div className="flex items-center gap-2">
          <Volume2 className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <label htmlFor="voice-select" className="sr-only">
            Select voice identity
          </label>
          <select
            id="voice-select"
            value={config.voiceName}
            onChange={(e) => void onChangeVoice(e.target.value as VoiceName)}
            className="min-h-[40px] rounded-xl border border-slate-700 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 outline-none transition-colors focus:border-indigo-500"
          >
            {VOICES.map((v) => (
              <option key={v.name} value={v.name}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-800/80 pt-3 text-xs text-slate-400">
        <span>
          {mode === 'zh-TW' ? '同步引擎' : 'Renderer'}:{' '}
          <span className="font-mono text-slate-200">{config.lipSyncProvider}</span>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          {mode === 'zh-TW'
            ? '中英文共用同一聲線'
            : 'Unified voice across English & Traditional Chinese'}
        </span>
      </div>
    </div>
  );
}
