/** Web: same origin, and the browser sends the session cookie itself. */
export const request = (path: string, init: RequestInit = {}) =>
  fetch(path, { ...init, credentials: "same-origin" });
