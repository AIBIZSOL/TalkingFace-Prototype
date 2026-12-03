import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/env.ts';
import type {
  ILipSyncAdapter,
  LipSyncInput,
  LipSyncOutput,
} from './lipSync.types.ts';

export class HttpWorkerAdapter implements ILipSyncAdapter {
  async animate(input: LipSyncInput): Promise<LipSyncOutput> {
    if (!env.lipSyncWorkerUrl) {
      throw new Error('LIPSYNC_WORKER_URL is not configured.');
    }

    const parsedUrl = new URL(env.lipSyncWorkerUrl);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new Error('LIPSYNC_WORKER_URL must use http or https.');
    }

    const [photoBytes, audioBytes] = await Promise.all([
      fs.readFile(input.photoDiskPath),
      fs.readFile(input.audioDiskPath),
    ]);

    const form = new FormData();
    form.append('image', new Blob([photoBytes]), path.basename(input.photoDiskPath));
    form.append(
      'audio',
      new Blob([audioBytes], { type: 'audio/wav' }),
      path.basename(input.audioDiskPath),
    );

    const res = await fetch(parsedUrl.toString(), {
      method: 'POST',
      body: form,
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`LipSync worker error (${res.status}): ${text}`);
    }

    const videoBuffer = Buffer.from(await res.arrayBuffer());
    const videosDir = path.resolve(env.storageDir, 'videos');
    await fs.mkdir(videosDir, { recursive: true });

    const safeOutput = path.basename(input.outputFilename);
    const finalPath = path.resolve(videosDir, safeOutput);
    if (!finalPath.startsWith(videosDir + path.sep)) {
      throw new Error('Invalid video output path.');
    }

    await fs.writeFile(finalPath, videoBuffer);
    return { videoUrl: `/media/videos/${safeOutput}` };
  }
}
