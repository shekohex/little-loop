/** Web: the offline screen (`scripts/service-worker.js`). Not under Metro. */
export const registerOfflineScreen = () => {
  if (__DEV__ || !globalThis.navigator?.serviceWorker) return;
  navigator.serviceWorker.register("/sw.js").catch(() => {
    // Private browsing may refuse; the app works the same without it.
  });
};
