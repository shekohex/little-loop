/**
 * Where Android's Google sign-in ends: opened by the app itself, or by the App
 * Link `https://<server>/app/auth?code=…` after signing in with the browser. A
 * browser that lands here is shown the server's own page instead.
 */
import { type Href, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { useAccount } from "../../account/AccountProvider.tsx";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { Loading } from "../../components/Status.tsx";

export default function AppAuth() {
  const { code, error } = useLocalSearchParams<{ code?: string; error?: string }>();
  const { refresh } = useAccount();
  const { session } = useBackend();
  const router = useRouter();

  useEffect(() => {
    void (async () => {
      try {
        const { returnTo, problem } = await session.finishSignIn(code, error);
        await refresh();
        router.replace((problem ? `${returnTo}?error=${problem}` : returnTo) as Href);
      } catch {
        // Never leave a stale link on a loading screen.
        router.replace("/");
      }
    })();
  }, [code, error, refresh, router, session]);

  return <Loading />;
}
