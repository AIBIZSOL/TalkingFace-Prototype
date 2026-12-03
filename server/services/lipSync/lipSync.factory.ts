import { env } from '../../config/env.ts';
import { HttpWorkerAdapter } from './httpWorker.adapter.ts';
import type { ILipSyncAdapter } from './lipSync.types.ts';
import { MockAudioAdapter } from './mockAudio.adapter.ts';
import { SadTalkerAdapter } from './sadTalker.adapter.ts';

export function createLipSyncAdapter(): ILipSyncAdapter {
  switch (env.lipSyncProvider) {
    case 'sadtalker':
      return new SadTalkerAdapter();
    case 'http-worker':
      return new HttpWorkerAdapter();
    case 'mock-audio':
    default:
      return new MockAudioAdapter();
  }
}
