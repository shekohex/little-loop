/** What the web build needs to know about the host without importing the native one. */
export interface HostText {
  readonly title: string;
  readonly text: string;
  readonly deviceName: string;
}
export interface HostSnapshot {
  readonly info: {
    readonly port: number;
    readonly deviceId: string;
    readonly fingerprint: string;
    readonly addresses: ReadonlyArray<string>;
  } | null;
  readonly peers: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly platform: string;
    readonly pairedAt: number;
    readonly lastSeen: number;
  }>;
}
export interface Offer {
  readonly code: string;
  readonly expiresAt: number;
  readonly fingerprint: string;
  readonly addresses: ReadonlyArray<string>;
  readonly port: number;
}

export interface LanHost {
  readonly subscribe: (listener: () => void) => () => void;
  readonly snapshot: () => HostSnapshot;
  readonly isEnabled: () => Promise<boolean>;
  readonly askNotifications: () => Promise<boolean>;
  readonly enable: (text: HostText) => Promise<void>;
  readonly resume: (text: HostText) => Promise<void>;
  readonly disable: () => Promise<void>;
  readonly newOffer: (name: string) => Offer;
  readonly cancelOffer: () => void;
  readonly removePeer: (id: string) => void;
  readonly refresh: () => void;
}
