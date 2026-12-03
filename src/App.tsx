import { AlertCircle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AvatarConfigurator } from './components/AvatarConfigurator.tsx';
import { ChatPanel } from './components/ChatPanel.tsx';
import { TalkingStage, type AvatarStyle } from './components/TalkingStage.tsx';
import { api } from './services/api.ts';
import type {
  AvatarConfig,
  ChatMode,
  ChatTurn,
  PipelineMetrics,
  VoiceName,
} from './types/talkingFace.ts';

export default function App() {
  const sessionId = useMemo(() => crypto.randomUUID(), []);
  const [mode, setMode] = useState<ChatMode>('en');
  const [avatarConfig, setAvatarConfig] = useState<AvatarConfig>({
    photoUrl: null,
    cartoonUrl: null,
    voiceName: 'Kore',
    lipSyncProvider: 'mock-audio',
  });
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [activeTurn, setActiveTurn] = useState<ChatTurn | null>(null);
  const [replayNonce, setReplayNonce] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avatarStyle, setAvatarStyle] = useState<AvatarStyle>(() =>
    localStorage.getItem('avatarStyle') === 'anime' ? 'anime' : 'photo',
  );
  const [isGeneratingCartoon, setIsGeneratingCartoon] = useState(false);
  const [lastMetrics, setLastMetrics] = useState<PipelineMetrics | null>(null);

  useEffect(() => {
    api
      .getAvatarConfig()
      .then(setAvatarConfig)
      .catch((err) =>
        setError(
          err instanceof Error ? err.message : 'Failed to load avatar config.',
        ),
      );
  }, []);

  async function handleUploadPhoto(file: File) {
    setError(null);
    try {
      const updated = await api.uploadPhoto(file);
      setAvatarConfig(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    }
  }

  function handleChangeStyle(style: AvatarStyle) {
    setAvatarStyle(style);
    localStorage.setItem('avatarStyle', style);
  }

  async function handleGenerateCartoon() {
    setError(null);
    setIsGeneratingCartoon(true);
    try {
      const updated = await api.generateCartoon();
      setAvatarConfig(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Anime conversion failed.');
    } finally {
      setIsGeneratingCartoon(false);
    }
  }

  async function handleChangeVoice(voiceName: VoiceName) {
    setError(null);
    try {
      const updated = await api.updateVoice(voiceName);
      setAvatarConfig(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update voice.');
    }
  }

  async function handleSend(message: string) {
    setError(null);
    const optimisticUserTurn: ChatTurn = {
      id: crypto.randomUUID(),
      role: 'user',
      mode,
      text: message,
      createdAt: new Date().toISOString(),
    };
    setTurns((prev) => [...prev, optimisticUserTurn]);
    setIsSending(true);

    try {
      const result = await api.sendTalkTurn({ sessionId, message, mode });
      setTurns((prev) => [...prev, result.turn]);
      setActiveTurn(result.turn);
      setReplayNonce((n) => n + 1);
      setLastMetrics(result.metrics);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate reply.');
    } finally {
      setIsSending(false);
    }
  }

  function handleReplayTurn(turn: ChatTurn) {
    setActiveTurn(turn);
    setReplayNonce((n) => n + 1);
  }

  async function handleReset() {
    setError(null);
    try {
      await api.resetSession(sessionId);
      setTurns([]);
      setActiveTurn(null);
      setLastMetrics(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset session.');
    }
  }

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100">
      <header className="border-b border-slate-800/80">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-8 px-6 py-4">
          <span className="whitespace-nowrap shrink-0 text-lg font-semibold tracking-tight text-white">
            Vespera Talking Face
          </span>

          <button
            type="button"
            onClick={() => void handleReset()}
            disabled={isSending || turns.length === 0}
            className="min-h-[38px] whitespace-nowrap shrink-0 rounded-lg border border-slate-700 bg-slate-800/70 px-4 py-1.5 text-xs font-medium text-slate-200 transition-colors duration-150 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {mode === 'zh-TW' ? '重新開始對話' : 'New Session'}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-6 py-8">
        <section className="mb-6">
          <h1 className="max-w-2xl text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            {mode === 'zh-TW'
              ? '雙語虛擬人像對話工作台'
              : 'Bilingual Talking Portrait Studio'}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-400">
            {mode === 'zh-TW'
              ? '上傳正面人像照片並選擇聲線，即可在英文與繁體中文之間無縫切換對話。'
              : 'Upload a portrait photo, pick a shared voice identity, and switch seamlessly between English and Traditional Chinese.'}
          </p>
        </section>

        {error && (
          <div
            role="alert"
            className="mb-6 flex items-center gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-3 text-sm text-rose-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <section className="space-y-4 lg:col-span-5">
            <TalkingStage
              photoUrl={avatarConfig.photoUrl}
              cartoonUrl={avatarConfig.cartoonUrl}
              avatarStyle={avatarStyle}
              isGeneratingCartoon={isGeneratingCartoon}
              onChangeStyle={handleChangeStyle}
              onGenerateCartoon={handleGenerateCartoon}
              activeTurn={activeTurn}
              replayNonce={replayNonce}
              isGenerating={isSending}
              mode={mode}
              onUploadPhoto={handleUploadPhoto}
            />
            <AvatarConfigurator
              config={avatarConfig}
              mode={mode}
              onUploadPhoto={handleUploadPhoto}
              onChangeVoice={handleChangeVoice}
            />
          </section>

          <section className="lg:col-span-7">
            <ChatPanel
              mode={mode}
              onModeChange={setMode}
              turns={turns}
              isSending={isSending}
              disabled={!avatarConfig.photoUrl}
              lastMetrics={lastMetrics}
              onSend={handleSend}
              onReplayTurn={handleReplayTurn}
              onReset={handleReset}
            />
          </section>
        </div>
      </main>
    </div>
  );
}
