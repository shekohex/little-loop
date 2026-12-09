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

export interface FoundService {
  readonly name: string;
  readonly id: string;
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
