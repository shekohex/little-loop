/** The Kotlin module `modules/lan-link`, typed. Native only: the web build has no LAN link. */
import { requireNativeModule } from "expo";

export interface ServiceInfo {
  readonly port: number;
  readonly deviceId: string;
  readonly fingerprint: string;
  readonly addresses: ReadonlyArray<string>;
}

export interface PairingOfferNative {
  readonly secret: string;
  readonly expiresAt: number;
  readonly deviceId: string;
  readonly fingerprint: string;
  readonly port: number;
  readonly addresses: ReadonlyArray<string>;
}

export interface PeerNative {
  readonly id: string;
  readonly name: string;
  readonly platform: string;
  readonly pairedAt: number;
  readonly lastSeen: number;
}

export interface ForwardedRequest {
  readonly id: string;
  readonly method: string;
  readonly path: string;
  readonly query: string;
  readonly peerId: string;
  readonly headers: Record<string, string>;
  readonly bodyText?: string;
  readonly bodyBase64?: string;
}

export interface NativeRequest {
  readonly hosts: ReadonlyArray<string>;
  readonly port: number;
  readonly fingerprint: string;
  readonly method: string;
  readonly path: string;
  readonly headers?: Record<string, string>;
  readonly bodyText?: string;
  readonly bodyFile?: string;
  readonly bodyOffset?: number;
  readonly bodyLength?: number;
  readonly requestId?: string;
  readonly timeoutMs?: number;
  readonly connectMs?: number;
}

export interface NativeResponse {
  readonly status: number;
  readonly bodyText: string;
}

/**
 * A device seen on the network. `beacon` is all it advertises: a short value
 * derived from its id (`beaconOf`), never the id itself.
 */
export interface FoundService {
  readonly name: string;
  readonly beacon: string;
  readonly host: string;
  readonly port: number;
}

interface Events {
  onRequest: (event: ForwardedRequest) => void;
  onPeersChanged: (event: { paired?: string; removed?: string; renamed?: string }) => void;
  onPeerFound: (event: FoundService) => void;
  onPeerLost: (event: { name: string }) => void;
  onProgress: (event: { requestId: string; sent: number }) => void;
}

interface Module {
  startService(options: {
    title: string;
    text: string;
    uploadsDirectory: string;
  }): Promise<ServiceInfo>;
  stopService(): Promise<void>;
  serviceInfo(): ServiceInfo | null;
  newPairingOffer(deviceName: string): PairingOfferNative;
  cancelPairingOffer(): void;
  /** "Delete all my data": the service, every paired phone, the keys, the settings and every file the app keeps. */
  eraseAll(): Promise<void>;
  peers(): PeerNative[];
  removePeer(id: string): boolean;
  renamePeer(id: string, name: string): void;
  respond(
    id: string,
    status: number,
    headers: Record<string, string> | null,
    text: string | null,
    filePath: string | null,
  ): void;
  clientFingerprint(): string;
  request(options: NativeRequest): Promise<NativeResponse>;
  /** What a device with this id advertises on the network. */
  beaconOf(deviceId: string): string;
  /** The ZXing capture screen: the text of the QR code, or null if none was read. */
  scanQr(prompt: string): Promise<string | null>;
  startDiscovery(): void;
  stopDiscovery(): void;
  setProxyTargets(
    targets: ReadonlyArray<{
      deviceId: string;
      hosts: ReadonlyArray<string>;
      port: number;
      fingerprint: string;
    }>,
  ): void;
  proxyBase(): string;
  addListener<K extends keyof Events>(name: K, listener: Events[K]): { remove: () => void };
}

export const lanLink = requireNativeModule<Module>("LanLink");

/** Opens the ZXing capture screen; the text of the code, or `null` if none was read. */
export const scanQrCode = (prompt: string) => lanLink.scanQr(prompt);
