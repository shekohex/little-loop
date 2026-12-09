/**
 * The child device's side of LAN access, as the screens see it: an on/off switch
 * (kept in the keystore-backed device store, so a restored backup never turns a
 * network service on by itself), the pairing offer, and the paired phones. The
 * switch is turned on only from the PIN-protected settings; while it is on a
 * foreground service keeps the server running, with one quiet notification.
 */
import { encodePairingOffer } from "@littleloop/shared/lan";
import { deviceStore } from "../../device/store";
import { lanLink } from "../link.native.ts";
import { handleRequest, setDeviceName } from "./handlers.native.ts";
import { askNotifications } from "./notifications";
import type { HostSnapshot, HostText, LanHost, Offer } from "./types.ts";
import { lanUploads, uploadsDirectory } from "./uploads.native.ts";

const enabledKey = "littleloop.lan-host";

export type { HostSnapshot, HostText, Offer } from "./types.ts";

let snapshot: HostSnapshot = { info: null, peers: [] };
const listeners = new Set<() => void>();
let wired = false;

const refresh = () => {
  snapshot = { info: lanLink.serviceInfo(), peers: lanLink.peers() };
  for (const listener of listeners) listener();
};

const wire = () => {
  if (wired) return;
  wired = true;
  lanLink.addListener("onRequest", (request) => void handleRequest(request));
  lanLink.addListener("onPeersChanged", refresh);
};

export const lanHost: LanHost = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  snapshot: () => snapshot,

  isEnabled: async () => (await deviceStore.get(enabledKey).catch(() => null)) === "1",

  askNotifications,

  /** Starts the service. Throws if the phone refused to run it. */
  enable: async (text: HostText) => {
    wire();
    setDeviceName(text.deviceName);
    lanUploads.sweep();
    await lanLink.startService({
      title: text.title,
      text: text.text,
      uploadsDirectory: uploadsDirectory(),
    });
    await deviceStore.set(enabledKey, "1");
    refresh();
  },

  /** At app start: carries on if it was on. A failure only means it stays off until the switch is used. */
  resume: async (text: HostText) => {
    if (!(await lanHost.isEnabled())) return;
    try {
      await lanHost.enable(text);
    } catch {
      refresh();
    }
  },

  disable: async () => {
    await deviceStore.remove(enabledKey);
    lanLink.cancelPairingOffer();
    await lanLink.stopService();
    refresh();
  },

  newOffer: (name: string): Offer => {
    const offer = lanLink.newPairingOffer(name);
    return {
      code: encodePairingOffer({
        v: 1,
        id: offer.deviceId,
        name,
        fp: offer.fingerprint,
        hosts: offer.addresses,
        port: offer.port,
        secret: offer.secret,
      }),
      expiresAt: offer.expiresAt,
      fingerprint: offer.fingerprint,
      addresses: offer.addresses,
      port: offer.port,
    };
  },
  cancelOffer: () => lanLink.cancelPairingOffer(),

  removePeer: (id: string) => {
    lanLink.removePeer(id);
    refresh();
  },
  refresh,
};
