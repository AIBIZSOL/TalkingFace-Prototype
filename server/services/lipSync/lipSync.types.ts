export interface LipSyncInput {
  photoDiskPath: string;
  audioDiskPath: string;
  outputFilename: string;
}

export interface LipSyncOutput {
  videoUrl: string | null;
}

export interface ILipSyncAdapter {
  animate(input: LipSyncInput): Promise<LipSyncOutput>;
}
