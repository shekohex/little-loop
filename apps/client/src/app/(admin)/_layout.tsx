import { Slot } from "expo-router";
import { Guard } from "../../account/Guard.tsx";

/** Server admin dashboard routes. */
export default function AdminLayout() {
  return (
    <Guard area="admin">
      <Slot />
    </Guard>
  );
}
