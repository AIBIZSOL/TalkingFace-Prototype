import type {
  ILipSyncAdapter,
  LipSyncInput,
  LipSyncOutput,
} from './lipSync.types.ts';

export class MockAudioAdapter implements ILipSyncAdapter {
  async animate(_input: LipSyncInput): Promise<LipSyncOutput> {
    return { videoUrl: null };
  }
}
