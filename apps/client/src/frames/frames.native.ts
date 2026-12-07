export interface Still {
  readonly uri: string;
  readonly picture: Blob;
}

export interface Frames {
  readonly seconds: number;
  readonly at: (seconds: number) => Promise<Still | null>;
  readonly close: () => void;
}

/** Taking frames in the app comes with the Android build; a picture can be uploaded. */
export const openFrames = async (_path: string): Promise<Frames | null> => null;
