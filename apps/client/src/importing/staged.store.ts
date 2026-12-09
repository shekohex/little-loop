/** The store build keeps no shared link: the share sheet offers video files only. */
export const stagedLink = {
  keep: async (_text: string): Promise<string | null> => null,
  read: async (): Promise<string | null> => null,
  drop: async (): Promise<void> => {},
};
