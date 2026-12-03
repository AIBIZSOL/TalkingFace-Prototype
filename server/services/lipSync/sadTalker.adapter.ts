import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/env.ts';
import type {
  ILipSyncAdapter,
  LipSyncInput,
  LipSyncOutput,
} from './lipSync.types.ts';

export class SadTalkerAdapter implements ILipSyncAdapter {
  async animate(input: LipSyncInput): Promise<LipSyncOutput> {
    const videosDir = path.resolve(env.storageDir, 'videos');
    const tempDir = path.resolve(videosDir, `job_${Date.now()}`);
    await fs.mkdir(tempDir, { recursive: true });

    try {
      await new Promise<void>((resolve, reject) => {
        const proc = spawn(
          env.sadTalkerPython,
          [
            env.sadTalkerScript,
            '--driven_audio',
            input.audioDiskPath,
            '--source_image',
            input.photoDiskPath,
            '--result_dir',
            tempDir,
            '--still',
            '--preprocess',
            'full',
            '--enhancer',
            'gfpgan',
          ],
          { shell: false },
        );

        let stderr = '';
        proc.stderr.on('data', (chunk) => {
          stderr += chunk.toString();
        });

        proc.on('error', (err) => reject(err));
        proc.on('close', (code) => {
          if (code === 0) resolve();
          else reject(new Error(`SadTalker exited (${code}): ${stderr}`));
        });
      });

      const files = await fs.readdir(tempDir);
      const mp4File = files.find((f) => f.endsWith('.mp4'));
      if (!mp4File) {
        throw new Error('SadTalker completed without producing an MP4 file.');
      }

      const safeOutput = path.basename(input.outputFilename);
      const finalPath = path.resolve(videosDir, safeOutput);
      if (!finalPath.startsWith(videosDir + path.sep)) {
        throw new Error('Invalid video output path.');
      }

      await fs.rename(path.resolve(tempDir, mp4File), finalPath);
      return { videoUrl: `/media/videos/${safeOutput}` };
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  }
}
