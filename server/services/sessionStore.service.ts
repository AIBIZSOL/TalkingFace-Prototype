import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ALLOWED_VOICES,
  type AvatarConfig,
  type ChatTurn,
  type VoiceName,
} from '../../src/types/talkingFace.ts';
import { env } from '../config/env.ts';

interface PersistedAvatarMeta {
  photoFilename: string | null;
  cartoonFilename?: string | null;
  voiceName: VoiceName;
}

const uploadsDir = path.resolve(env.storageDir, 'uploads');
const metaPath = path.resolve(env.storageDir, 'avatar-config.json');

class SessionStore {
  private photoDiskPath: string | null = null;
  private photoUrl: string | null = null;
  private cartoonFilename: string | null = null;
  private voiceName: VoiceName = 'Kore';
  private histories = new Map<string, ChatTurn[]>();

  constructor() {
    this.loadPersistedAvatar();
  }

  private loadPersistedAvatar(): void {
    try {
      if (!fsSync.existsSync(metaPath)) return;
      const raw = fsSync.readFileSync(metaPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedAvatarMeta>;

      if (parsed.voiceName && ALLOWED_VOICES.includes(parsed.voiceName)) {
        this.voiceName = parsed.voiceName;
      }

      if (parsed.photoFilename) {
        const safeName = path.basename(parsed.photoFilename);
        const resolved = path.resolve(uploadsDir, safeName);
        if (
          resolved.startsWith(uploadsDir + path.sep) &&
          fsSync.existsSync(resolved)
        ) {
          this.photoDiskPath = resolved;
          this.photoUrl = `/media/uploads/${safeName}`;

          if (parsed.cartoonFilename) {
            const cartoonName = path.basename(parsed.cartoonFilename);
            const cartoonPath = path.resolve(uploadsDir, cartoonName);
            if (fsSync.existsSync(cartoonPath)) this.cartoonFilename = cartoonName;
          }
        }
      }
    } catch {
      // Ignore corrupted metadata file and start fresh
    }
  }

  private async persistAvatarMeta(): Promise<void> {
    await fs.mkdir(env.storageDir, { recursive: true });
    const payload: PersistedAvatarMeta = {
      photoFilename: this.photoDiskPath ? path.basename(this.photoDiskPath) : null,
      cartoonFilename: this.cartoonFilename,
      voiceName: this.voiceName,
    };
    await fs.writeFile(metaPath, JSON.stringify(payload, null, 2), 'utf8');
  }

  getAvatarConfig(): AvatarConfig {
    return {
      photoUrl: this.photoUrl,
      cartoonUrl: this.cartoonFilename ? `/media/uploads/${this.cartoonFilename}` : null,
      voiceName: this.voiceName,
      lipSyncProvider: env.lipSyncProvider,
    };
  }

  getPhotoDiskPath(): string | null {
    return this.photoDiskPath;
  }

  getVoiceName(): VoiceName {
    return this.voiceName;
  }

  async setPhoto(diskPath: string, publicUrl: string): Promise<AvatarConfig> {
    const resolved = path.resolve(diskPath);
    if (!resolved.startsWith(uploadsDir + path.sep)) {
      throw new Error('Invalid upload path.');
    }
    this.photoDiskPath = resolved;
    this.photoUrl = publicUrl;
    this.cartoonFilename = null; // belongs to the previous photo
    await this.persistAvatarMeta();
    return this.getAvatarConfig();
  }

  async setCartoon(filename: string): Promise<AvatarConfig> {
    this.cartoonFilename = path.basename(filename);
    await this.persistAvatarMeta();
    return this.getAvatarConfig();
  }

  async setVoice(voiceName: VoiceName): Promise<AvatarConfig> {
    this.voiceName = voiceName;
    await this.persistAvatarMeta();
    return this.getAvatarConfig();
  }

  getHistory(sessionId: string): ChatTurn[] {
    return this.histories.get(sessionId) ?? [];
  }

  appendTurns(sessionId: string, turns: ChatTurn[]): void {
    const existing = this.getHistory(sessionId);
    this.histories.set(sessionId, [...existing, ...turns].slice(-20));
  }

  clearHistory(sessionId: string): void {
    this.histories.delete(sessionId);
  }
}

export const sessionStore = new SessionStore();
