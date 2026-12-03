import { Loader2, RefreshCw, RotateCcw, Sparkles, Upload, User, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { prepareCartoonMouth, renderCartoonFrame, type CartoonMouth } from '../lib/cartoonMouth.ts';
import { buildFaceRig, renderFaceRig, type FaceRig } from '../lib/faceRig.ts';
import { readSpeechFeatures, VisemeTracker, type SpeechFeatures } from '../lib/visemes.ts';
import type { ChatMode, ChatTurn } from '../types/talkingFace.ts';

export type AvatarStyle = 'photo' | 'anime';

interface TalkingStageProps {
  photoUrl: string | null;
  cartoonUrl: string | null;
  avatarStyle: AvatarStyle;
  isGeneratingCartoon: boolean;
  activeTurn: ChatTurn | null;
  replayNonce: number;
  isGenerating: boolean;
  mode: ChatMode;
  onUploadPhoto: (file: File) => Promise<void>;
  onChangeStyle: (style: AvatarStyle) => void;
  onGenerateCartoon: () => Promise<void>;
}

type RigStatus = 'idle' | 'loading' | 'ready' | 'no-face' | 'error';

export function TalkingStage({
  photoUrl,
  cartoonUrl,
  avatarStyle,
  isGeneratingCartoon,
  activeTurn,
  replayNonce,
  isGenerating,
  mode,
  onUploadPhoto,
  onChangeStyle,
  onGenerateCartoon,
}: TalkingStageProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceConnectedRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const energyRef = useRef(0);
  const featuresRef = useRef<SpeechFeatures | null>(null);
  const opennessRef = useRef(0);
  const visemesRef = useRef(new VisemeTracker());
  const mouthRafRef = useRef<number | null>(null);

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechEnergy, setSpeechEnergy] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [rig, setRig] = useState<FaceRig | null>(null);
  const [cartoonMouth, setCartoonMouth] = useState<CartoonMouth | null>(null);
  const [rigStatus, setRigStatus] = useState<RigStatus>('idle');

  const hasVideo = Boolean(activeTurn?.videoUrl);
  const isAnime = avatarStyle === 'anime';
  // In anime style, show the cartoon once it exists (the photo until then).
  const displayUrl = isAnime && cartoonUrl ? cartoonUrl : photoUrl;
  const cartoonActive = isAnime && Boolean(cartoonUrl);

  useEffect(() => {
    setImageError(false);
  }, [displayUrl]);

  // Locate the face once per image so the mouth can be animated in-browser.
  useEffect(() => {
    setRig(null);
    setCartoonMouth(null);
    if (!displayUrl) {
      setRigStatus('idle');
      return;
    }
    let cancelled = false;
    setRigStatus('loading');
    buildFaceRig(displayUrl)
      .then((built) => {
        if (cancelled) return;
        setCartoonMouth(built && cartoonActive ? prepareCartoonMouth(built) : null);
        setRig(built);
        setRigStatus(built ? 'ready' : 'no-face');
      })
      .catch((err) => {
        if (cancelled) return;
        console.warn('Lip-sync face rig failed:', err);
        setRigStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [displayUrl, cartoonActive]);

  // Draw the resting face as soon as the rig is ready.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!rig || !canvas) return;
    canvas.width = rig.width;
    canvas.height = rig.height;
    opennessRef.current = 0;
    visemesRef.current.reset();
    const ctx = canvas.getContext('2d');
    if (ctx) renderFaceRig(ctx, rig, 0);
  }, [rig]);

  // Animate the mouth while audio is playing.
  const animateMouth = rig !== null && !hasVideo && isSpeaking;
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!rig || !ctx) return;

    const tick = () => {
      let keepGoing: boolean;
      if (cartoonMouth) {
        // Cartoon: pick a mouth shape for each sound.
        const tracker = visemesRef.current;
        const pose = tracker.update(animateMouth ? featuresRef.current : null);
        renderCartoonFrame(ctx, rig, cartoonMouth, pose, animateMouth || !tracker.isAtRest());
        keepGoing = animateMouth || !tracker.isAtRest();
        if (!keepGoing) renderCartoonFrame(ctx, rig, cartoonMouth, pose, false);
      } else {
        // Photo: open the jaw with the loudness.
        const energy = animateMouth ? energyRef.current : 0;
        const target = Math.min(1, Math.max(0, (energy - 0.06) / 0.55));
        const current = opennessRef.current;
        // Open quickly, close a bit slower, like a real jaw.
        const next = current + (target - current) * (target > current ? 0.55 : 0.3);
        opennessRef.current = next < 0.01 ? 0 : next;
        renderFaceRig(ctx, rig, opennessRef.current);
        keepGoing = animateMouth || opennessRef.current > 0;
      }
      mouthRafRef.current = keepGoing ? requestAnimationFrame(tick) : null;
    };
    mouthRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (mouthRafRef.current !== null) cancelAnimationFrame(mouthRafRef.current);
      mouthRafRef.current = null;
    };
  }, [rig, cartoonMouth, animateMouth]);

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
    energyRef.current = 0;
    featuresRef.current = null;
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
        // 1024 gives ~47 Hz frequency bins: enough to tell vowels apart.
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.5;
        source.connect(analyser);
        analyser.connect(audioCtxRef.current.destination);
        analyserRef.current = analyser;
        sourceConnectedRef.current = audioEl;
      }

      const analyser = analyserRef.current;
      if (!analyser) return;
      const timeBuf = new Uint8Array(analyser.fftSize);
      const freqBuf = new Float32Array(analyser.frequencyBinCount);

      const tick = () => {
        const features = readSpeechFeatures(analyser, timeBuf, freqBuf);
        featuresRef.current = features;
        energyRef.current = features.energy;
        setSpeechEnergy(features.energy);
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
            src={displayUrl ?? undefined}
            alt="Configured talking avatar portrait"
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
            style={{
              transform: `scale(${portraitScale.toFixed(4)})`,
            }}
            className={`h-full w-full object-cover transition-transform duration-100 ease-out will-change-transform ${
              rig ? 'invisible' : ''
            }`}
          />

          {/* In-browser lip-sync: the portrait redrawn with a moving mouth */}
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            style={{
              transform: `scale(${portraitScale.toFixed(4)})`,
            }}
            className={`absolute inset-0 h-full w-full object-cover transition-transform duration-100 ease-out will-change-transform ${
              rig ? '' : 'hidden'
            }`}
          />

          {(rigStatus === 'loading' || rigStatus === 'no-face' || rigStatus === 'error') && (
            <div className="absolute top-14 left-4 z-20 rounded-lg border border-slate-700/70 bg-slate-950/80 px-3 py-1.5 text-xs text-slate-300 backdrop-blur-sm">
              {rigStatus === 'loading'
                ? mode === 'zh-TW'
                  ? '正在偵測臉部…'
                  : 'Detecting face…'
                : rigStatus === 'no-face'
                  ? cartoonActive
                    ? mode === 'zh-TW'
                      ? '動漫圖中未偵測到臉部，請重新生成'
                      : 'No face found in the cartoon: try regenerating'
                    : mode === 'zh-TW'
                      ? '未偵測到臉部，僅播放語音'
                      : 'No face found: audio only'
                  : mode === 'zh-TW'
                    ? '嘴型動畫載入失敗'
                    : 'Lip animation failed to load'}
            </div>
          )}

          {/* Photo / Anime style switch */}
          <div className="absolute top-16 right-4 z-20 flex items-center gap-1.5">
            {cartoonActive && !isGeneratingCartoon && (
              <button
                type="button"
                onClick={() => void onGenerateCartoon()}
                title={mode === 'zh-TW' ? '重新生成動漫頭像' : 'Regenerate anime avatar'}
                aria-label={mode === 'zh-TW' ? '重新生成動漫頭像' : 'Regenerate anime avatar'}
                className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-slate-700/70 bg-slate-950/80 text-slate-300 backdrop-blur-sm transition-colors duration-150 hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <div
              role="radiogroup"
              aria-label={mode === 'zh-TW' ? '頭像風格' : 'Avatar style'}
              className="inline-flex rounded-lg border border-slate-700/70 bg-slate-950/80 p-0.5 text-xs font-medium backdrop-blur-sm"
            >
              {(['photo', 'anime'] as const).map((style) => (
                <button
                  key={style}
                  type="button"
                  role="radio"
                  aria-checked={avatarStyle === style}
                  onClick={() => onChangeStyle(style)}
                  className={`min-h-[28px] rounded-md px-2.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ${
                    avatarStyle === style
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {style === 'photo'
                    ? mode === 'zh-TW'
                      ? '照片'
                      : 'Photo'
                    : mode === 'zh-TW'
                      ? '動漫'
                      : 'Anime'}
                </button>
              ))}
            </div>
          </div>

          {/* Anime style chosen but no cartoon yet */}
          {isAnime && !cartoonUrl && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/55 px-6 backdrop-blur-[2px]">
              <div className="flex max-w-xs flex-col items-center gap-3 rounded-2xl border border-slate-700/80 bg-slate-950/90 p-5 text-center">
                <Sparkles className="h-6 w-6 text-amber-300" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-100">
                  {mode === 'zh-TW' ? '把照片變成動漫角色' : 'Turn your photo into an anime character'}
                </p>
                <p className="text-xs leading-relaxed text-slate-400">
                  {mode === 'zh-TW'
                    ? '以手繪日本動畫電影風格重新繪製，嘴型會隨語音變化。約需 10 至 30 秒。'
                    : 'Redrawn in a hand-painted Japanese animated-film style, with mouth shapes that follow the speech. Takes about 10–30 seconds.'}
                </p>
                <button
                  type="button"
                  disabled={isGeneratingCartoon}
                  onClick={() => void onGenerateCartoon()}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-indigo-500 disabled:cursor-wait disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
                >
                  {isGeneratingCartoon ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  )}
                  {isGeneratingCartoon
                    ? mode === 'zh-TW'
                      ? '繪製中…'
                      : 'Drawing…'
                    : mode === 'zh-TW'
                      ? '生成動漫頭像'
                      : 'Create anime avatar'}
                </button>
              </div>
            </div>
          )}

          {/* Regenerating an existing cartoon */}
          {cartoonActive && isGeneratingCartoon && (
            <div className="absolute top-28 right-4 z-20 inline-flex items-center gap-2 rounded-lg border border-slate-700/70 bg-slate-950/80 px-3 py-1.5 text-xs text-slate-300 backdrop-blur-sm">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" aria-hidden="true" />
              {mode === 'zh-TW' ? '重新繪製中…' : 'Redrawing…'}
            </div>
          )}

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
