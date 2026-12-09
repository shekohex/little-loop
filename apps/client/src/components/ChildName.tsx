/**
 * A child's name, or, for a child with none (a name is optional by design), the
 * animal on their avatar, so two unnamed children can still be told apart.
 */
import type { ChildEntry } from "../backend/types.ts";
import { useAvatarName } from "./Avatar.tsx";

export function ChildName({ child }: { child: Pick<ChildEntry, "name" | "avatar"> }) {
  const avatarName = useAvatarName();
  return <>{child.name || avatarName(child.avatar)}</>;
}
