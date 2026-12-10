/**
 * One WebRTC connection between a guest's page and the host's (SPEC 4.5): the guest offers, the host answers, and both send their
 * ICE candidates as they find them (trickle ICE) through the table's socket (`signaling.ts`). The guest makes the data channel
 * (ordered and reliable). Each attempt has its own id (`cid`), so a late candidate of an attempt that was given up is ignored.
 *
 * `iceServers` holds the STUN servers and, on an attempt that wants the relay, the TURN relay's too (`ice.ts`): a guest's first
 * attempt is direct only, and once a direct attempt failed its offer says `relay`, so the host's side asks for the relay as well.
 */

export interface RtcSignal {
  readonly cid: string;
  readonly kind: 'offer' | 'answer' | 'candidate';
  readonly sdp?: string;
  readonly candidate?: RTCIceCandidateInit;
  /** On an offer: this attempt uses the TURN relay, so the answering side should too. */
  readonly relay?: boolean;
}

export function parseSignal(value: unknown): RtcSignal | null {
  if (typeof value !== 'object' || value === null) return null;
  const s = value as Record<string, unknown>;
  if (typeof s.cid !== 'string') return null;
  if ((s.kind === 'offer' || s.kind === 'answer') && typeof s.sdp === 'string') {
    return s.kind === 'offer' && s.relay === true
      ? { cid: s.cid, kind: s.kind, sdp: s.sdp, relay: true }
      : { cid: s.cid, kind: s.kind, sdp: s.sdp };
  }
  if (s.kind === 'candidate' && typeof s.candidate === 'object' && s.candidate !== null) {
    return { cid: s.cid, kind: 'candidate', candidate: s.candidate as RTCIceCandidateInit };
  }
  return null;
}

export interface PeerEvents {
  readonly send: (signal: RtcSignal) => void;
  /** The data channel is open. */
  readonly onChannel: (channel: RTCDataChannel) => void;
  /** The connection failed or died: the caller gives this attempt up. */
  readonly onFailed: () => void;
}

/** How the connection describes the path it took, for the lobby and the tests: direct, or through the relay. */
export type PathKind = 'direct' | 'relay' | 'unknown';

abstract class Peer {
  protected readonly pc: RTCPeerConnection;
  private remoteSet = false;
  private readonly early: RTCIceCandidateInit[] = [];
  private closed = false;

  constructor(
    readonly cid: string,
    iceServers: RTCIceServer[],
    protected readonly events: PeerEvents,
  ) {
    this.pc = new RTCPeerConnection({ iceServers });
    this.pc.onicecandidate = (event) => {
      if (event.candidate !== null) {
        this.events.send({ cid, kind: 'candidate', candidate: event.candidate.toJSON() });
      }
    };
    this.pc.onconnectionstatechange = () => {
      if (this.pc.connectionState === 'failed') this.fail();
    };
  }

  protected fail(): void {
    if (this.closed) return;
    this.close();
    this.events.onFailed();
  }

  protected async setRemote(description: RTCSessionDescriptionInit): Promise<void> {
    await this.pc.setRemoteDescription(description);
    this.remoteSet = true;
    for (const candidate of this.early.splice(0)) await this.addCandidate(candidate);
  }

  protected async addCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (!this.remoteSet) {
      this.early.push(candidate);
      return;
    }
    try {
      await this.pc.addIceCandidate(candidate);
    } catch {
      // A candidate the browser cannot use (another address family, say): the others still count.
    }
  }

  /** Direct or relayed, from the pair of candidates the connection chose. */
  async path(): Promise<PathKind> {
    try {
      const stats = await this.pc.getStats();
      let pairId: string | null = null;
      stats.forEach((report: { type: string; selectedCandidatePairId?: string }) => {
        if (report.type === 'transport' && report.selectedCandidatePairId) {
          pairId = report.selectedCandidatePairId;
        }
      });
      const pair = pairId === null ? undefined : stats.get(pairId);
      if (pair === undefined) return 'unknown';
      const local = stats.get(pair.localCandidateId);
      const remote = stats.get(pair.remoteCandidateId);
      return local?.candidateType === 'relay' || remote?.candidateType === 'relay'
        ? 'relay'
        : 'direct';
    } catch {
      return 'unknown';
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    try {
      this.pc.close();
    } catch {
      // Already closed.
    }
  }
}

/** The guest's side: makes the data channel and the offer. */
export class OfferingPeer extends Peer {
  constructor(
    cid: string,
    iceServers: RTCIceServer[],
    events: PeerEvents,
    private readonly relay = false,
  ) {
    super(cid, iceServers, events);
    const channel = this.pc.createDataChannel('game', { ordered: true });
    channel.onopen = () => events.onChannel(channel);
    void this.offer();
  }

  private async offer(): Promise<void> {
    try {
      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription(offer);
      const sdp = offer.sdp ?? '';
      this.events.send(
        this.relay
          ? { cid: this.cid, kind: 'offer', sdp, relay: true }
          : { cid: this.cid, kind: 'offer', sdp },
      );
    } catch {
      this.fail();
    }
  }

  async handle(signal: RtcSignal): Promise<void> {
    if (signal.cid !== this.cid) return;
    try {
      if (signal.kind === 'answer') await this.setRemote({ type: 'answer', sdp: signal.sdp ?? '' });
      else if (signal.kind === 'candidate' && signal.candidate)
        await this.addCandidate(signal.candidate);
    } catch {
      this.fail();
    }
  }
}

/** The host's side: answers one offer and receives the guest's data channel. */
export class AnsweringPeer extends Peer {
  constructor(cid: string, offerSdp: string, iceServers: RTCIceServer[], events: PeerEvents) {
    super(cid, iceServers, events);
    this.pc.ondatachannel = (event) => {
      const channel = event.channel;
      if (channel.readyState === 'open') events.onChannel(channel);
      else channel.onopen = () => events.onChannel(channel);
    };
    void this.answer(offerSdp);
  }

  private async answer(sdp: string): Promise<void> {
    try {
      await this.setRemote({ type: 'offer', sdp });
      const answer = await this.pc.createAnswer();
      await this.pc.setLocalDescription(answer);
      this.events.send({ cid: this.cid, kind: 'answer', sdp: answer.sdp ?? '' });
    } catch {
      this.fail();
    }
  }

  async handle(signal: RtcSignal): Promise<void> {
    if (signal.cid !== this.cid || signal.kind !== 'candidate' || !signal.candidate) return;
    await this.addCandidate(signal.candidate);
  }
}
