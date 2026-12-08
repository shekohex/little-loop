export type Haptic = "tap" | "success" | "error" | "pick";

/** The web has no haptics worth having. */
export const buzz = (_kind: Haptic) => {};
