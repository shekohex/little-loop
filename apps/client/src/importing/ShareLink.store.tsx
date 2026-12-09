import { Redirect } from "expo-router";

/** The store build has no link importer: a shared link goes nowhere. */
export function ShareLink() {
  return <Redirect href="/" />;
}
