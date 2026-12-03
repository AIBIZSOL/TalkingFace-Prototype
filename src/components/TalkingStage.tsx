import { Loader2, RotateCcw, Upload, User, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ChatMode, ChatTurn } from '../types/talkingFace.ts';

interface TalkingStageProps {
  photoUrl: string | null;
  activeTurn: ChatTurn | null;
  replayNonce: number;
  isGenerating: boolean;
  mode: ChatMode;
  onUploadPhoto: (file: File) => Promise<void>;
}

export function TalkingStage({
  photoUrl,
  activeTurn,
  replayNonce,
  isGenerating,
  mode,
  onUploadPhoto,
}: TalkingStageProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceConnectedRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechEnergy, setSpeechEnergy] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [imageError, setImageError] = useState(false);

  const hasVideo = Boolean(activeTurn?.videoUrl);

  useEffect(() => {
    setImageError(false);
  }, [photoUrl]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => undefined);
      }
    };
  }, []);

  function stopEnergyMeter() {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setSpeechEnergy(0);
  }

  function startEnergyMeter(audioEl: HTMLAudioElement) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => undefined);
      }

      if (sourceConnectedRef.current !== audioEl) {
        const source = audioCtxRef.current.createMediaElementSource(audioEl);
        const analyser = audioCtxRef.current.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        analyser.connect(audioCtxRef.current.destination);
        analyserRef.current = analyser;
        sourceConnectedRef.current = audioEl;
      }

      const analyser = analyserRef.current;
      if (!analyser) return;
      const buffer = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteTimeDomainData(buffer);
        let sum = 0;
        for (let i = 0; i < buffer.length; i += 1) {
          const centered = (buffer[i] - 128) / 128;
          sum += centered * centered;
        }
        const rms = Math.sqrt(sum / buffer.length);
        setSpeechEnergy(Math.min(1, rms * 4.2));
        rafRef.current = requestAnimationFrame(tick);
      };

      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // Fall back gracefully without analyser motion if browser blocks AudioContext
    }
  }

  useEffect(() => {
    if (!activeTurn) return;
    setIsSpeaking(true);

    if (activeTurn.videoUrl && videoRef.current) {
      videoRef.current.currentTime = 0;
      void videoRef.current.play().catch(() => setIsSpeaking(false));
    } else if (activeTurn.audioUrl && audioRef.current) {
      const audioEl = audioRef.current;
      audioEl.currentTime = 0;
      startEnergyMeter(audioEl);
      void audioEl.play().catch(() => {
        stopEnergyMeter();
        setIsSpeaking(false);
      });
    }
  }, [activeTurn, replayNonce]);

  function handleReplay() {
    if (!activeTurn) return;
    setIsSpeaking(true);
    if (activeTurn.videoUrl && videoRef.current) {
      videoRef.current.currentTime = 0;
      void videoRef.current.play().catch(() => setIsSpeaking(false));
    } else if (activeTurn.audioUrl && audioRef.current) {
      const audioEl = audioRef.current;
      audioEl.currentTime = 0;
      startEnergyMeter(audioEl);
      void audioEl.play().catch(() => {
        stopEnergyMeter();
        setIsSpeaking(false);
      });
    }
  }

  async function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      await onUploadPhoto(file);
    }
  }

  const stateLabel = isGenerating
    ? mode === 'zh-TW'
      ? '正在生成語音與回應'
      : 'Synthesizing voice'
    : isSpeaking
      ? mode === 'zh-TW'
        ? '說話中'
        : 'Speaking'
      : mode === 'zh-TW'
        ? '待機中'
        : 'Ready';

  const portraitScale = isSpeaking && !hasVideo ? 1 + speechEnergy * 0.025 : 1;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => void handleDrop(e)}
      className={`relative flex aspect-[4/5] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border bg-[#111827] transition-colors duration-150 ${
        isDragging ? 'border-indigo-400 bg-indigo-950/20' : 'border-slate-800'
      }`}
    >
      {/* Top State Indicator (Clean icon + label, no decorative pulsing dots) */}
      <div className="absolute top-4 left-4 z-20 inline-flex items-center gap-2 rounded-lg border border-slate-700/70 bg-slate-950/80 px-3 py-1.5 text-xs font-medium text-slate-200 backdrop-blur-sm">
        {isGenerating ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" aria-hidden="true" />
        ) : isSpeaking ? (
          <Volume2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
        ) : (
          <User className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        )}
        <span>{stateLabel}</span>
      </div>

      {/* Replay Button */}
      {activeTurn && !isGenerating && (
        <button
          type="button"
          onClick={handleReplay}
          title={mode === 'zh-TW' ? '重播語音' : 'Replay response'}
          aria-label={mode === 'zh-TW' ? '重播語音' : 'Replay response'}
          className="absolute top-4 right-4 z-20 inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-700/70 bg-slate-950/80 text-slate-200 backdrop-blur-sm transition-colors duration-150 hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        </button>
      )}

      {/* Portrait Empty / Fallback State */}
      {!photoUrl || imageError ? (
        <div className="flex max-w-xs flex-col items-center gap-4 px-6 text-center">
          <input
            ref={uploadInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onUploadPhoto(file);
              e.target.value = '';
            }}
            className="hidden"
          />
          <div className="flex h-24 w-24 items-center justify-center rounded-2xl border border-slate-700/80 bg-[#0B0F17] text-slate-400">
            <User className="h-11 w-11" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-slate-200">
              {mode === 'zh-TW' ? '上傳正面人像照片' : 'Upload a front-facing portrait'}
            </p>
            <p className="text-xs leading-relaxed text-slate-400">
              {mode === 'zh-TW'
                ? '建議使用光線均勻、表情自然閉嘴的正面照片，支援拖曳上傳。'
                : 'Drag and drop a JPG, PNG, or WebP portrait with even lighting and a neutral expression.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            className="inline-flex min-h-[40px] whitespace-nowrap shrink-0 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            {mode === 'zh-TW' ? '選擇照片' : 'Select Portrait'}
          </button>
        </div>
      ) : (
        <>
          <img
            src={photoUrl}
            alt="Configured talking avatar portrait"
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
            style={{
              transform: `scale(${portraitScale.toFixed(4)})`,
            }}
            className="h-full w-full object-cover transition-transform duration-100 ease-out will-change-transform"
          />

          {/* Lip-synced MP4 overlay when videoUrl is provided by SadTalker or HTTP worker */}
          {hasVideo && (
            <video
              ref={videoRef}
              key={activeTurn?.videoUrl}
              src={activeTurn?.videoUrl ?? undefined}
              playsInline
              onEnded={() => setIsSpeaking(false)}
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
                isSpeaking ? 'opacity-100' : 'pointer-events-none opacity-0'
              }`}
            />
          )}

          {/* Audio element for mock-audio mode */}
          {!hasVideo && activeTurn?.audioUrl && (
            <audio
              ref={audioRef}
              src={activeTurn.audioUrl}
              onEnded={() => {
                stopEnergyMeter();
                setIsSpeaking(false);
              }}
            />
          )}

          {/* Subtle real-time vocal waveform indicator during speech */}
          {isSpeaking && !hasVideo && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-4 bottom-20 z-20 flex h-8 items-end gap-1 rounded-lg bg-slate-950/70 px-2.5 py-1.5 backdrop-blur-sm"
            >
              {[0.55, 0.9, 1, 0.8, 0.5].map((weight, idx) => {
                const heightPct = Math.max(
                  20,
                  Math.min(100, Math.round((0.2 + speechEnergy * weight) * 100)),
                );
                return (
                  <span
                    key={idx}
                    style={{ height: `${heightPct}%` }}
                    className="w-1 rounded-sm bg-emerald-400 transition-[height] duration-75"
                  />
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Measured contrast scrim for live captions */}
      {activeTurn && photoUrl && !imageError && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-5 pt-12 pb-5">
          <p className="text-center text-sm leading-relaxed font-medium text-white drop-shadow-sm">
            {activeTurn.text}
          </p>
        </div>
      )}
    </div>
  );
}
