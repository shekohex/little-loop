/** Dependency-free, like `locale.ts`, so the client can use the values. */

/** The illustrated set a child's profile picks from. */
export const avatars = ["elephant", "rabbit", "fox", "lion"] as const;
export type Avatar = (typeof avatars)[number];

export const childNameMaxLength = 40;
