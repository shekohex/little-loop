import { Redirect } from "expo-router";

/** The full build has no unlock: nothing to sell, no limits, so the route goes home. */
export default function UnlockEverything() {
  return <Redirect href="/" />;
}
