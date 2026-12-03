import type {
  AvatarConfig,
  TalkRequest,
  TalkResponse,
  VoiceName,
} from '../types/talkingFace.ts';

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getAvatarConfig(): Promise<AvatarConfig> {
    return fetch('/api/avatar').then(handleJson<AvatarConfig>);
  },

  uploadPhoto(file: File): Promise<AvatarConfig> {
    const form = new FormData();
    form.append('photo', file);
    return fetch('/api/avatar/photo', {
      method: 'POST',
      body: form,
    }).then(handleJson<AvatarConfig>);
  },

  generateCartoon(): Promise<AvatarConfig> {
    return fetch('/api/avatar/cartoon', { method: 'POST' }).then(handleJson<AvatarConfig>);
  },

  updateVoice(voiceName: VoiceName): Promise<AvatarConfig> {
    return fetch('/api/avatar/config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ voiceName }),
    }).then(handleJson<AvatarConfig>);
  },

  sendTalkTurn(payload: TalkRequest): Promise<TalkResponse> {
    return fetch('/api/talk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then(handleJson<TalkResponse>);
  },

  resetSession(sessionId: string): Promise<void> {
    return fetch(`/api/talk/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    }).then((res) => {
      if (!res.ok) {
        throw new Error(`Failed to reset session (${res.status})`);
      }
    });
  },
};
