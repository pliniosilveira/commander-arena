/**
 * THROWAWAY SPIKE, issue 753 step 0: never merged. Two browsers open a WebRTC data channel with copy-paste signaling (an invite
 * link whose `#fragment` holds the host's compressed offer, and a reply code with the guest's compressed answer), then measure the
 * code sizes, the ICE gathering time, the chosen candidate pair and the round-trip time. Free public STUN, plus an optional TURN
 * relay whose short-lived settings the tester pastes in (never stored in the repository). No trickle ICE: each side waits for
 * gathering to finish so that one pasted message carries every candidate.
 */
import { gzipBase64url } from '../import/deck-issue';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];
/** Longest wait for ICE gathering; an unreachable STUN server can hold it open. */
const GATHER_TIMEOUT_MS = 15000;
/** Gathering also stops once the public (or relay) address is in and no new address came for this long (iOS on 5G never completes). */
const GATHER_QUIET_MS = 2000;
const PING_EVERY_MS = 1000;
const OFFER_PREFIX = '#o=';

type Role = 'host' | 'guest';

interface Gathered {
  sdp: string;
  ms: number;
  /** 'complete', 'quiet' (stopped early) or 'timeout'. */
  end: 'complete' | 'quiet' | 'timeout';
  firstSrflxMs: number | null;
  firstRelayMs: number | null;
  types: Record<string, number>;
}

/** The relay settings of this connection: pasted by the host, or carried in the invite. */
interface Relay {
  servers: RTCIceServer[];
  only: boolean;
}

const NO_RELAY: Relay = { servers: [], only: false };

/** The invite when it carries relay settings; otherwise the invite is the bare SDP. */
interface InvitePayload {
  s: string;
  r: RTCIceServer[];
  p: boolean;
}

interface Pair {
  local: string;
  remote: string;
  protocol: string;
  networkType: string;
}

const results: Record<string, string> = {};
const rtts: number[] = [];
let pageStart = performance.now();
let connectClickedAt: number | null = null;
let inviteShownAt = 0;
let lastPairs = 'no pairs at all';

// ---------------------------------------------------------------- codec

async function encode(sdp: string): Promise<string> {
  return gzipBase64url(sdp);
}

async function decode(code: string): Promise<string> {
  const clean = code.trim().replace(/^.*#o=/, '');
  const b64 = clean.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

/** Only the lines a data-channel connection needs; what a hand-rolled minimal format could carry. */
function essentialSdp(sdp: string): string {
  return sdp
    .split(/\r?\n/)
    .filter((l) =>
      /^a=(ice-ufrag|ice-pwd|fingerprint|setup|candidate|sctp-port|max-message-size)/.test(l),
    )
    .join('\n');
}

/**
 * The TURN servers of pasted relay settings: Cloudflare's answer (`{"iceServers": [...]}` or `{"iceServers": {...}}`), an array of
 * servers, or one server. Only the `turn:`/`turns:` addresses are kept; STUN is already configured.
 */
function parseRelay(text: string): RTCIceServer[] {
  const raw: unknown = JSON.parse(text);
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : typeof raw === 'object' && raw !== null && 'iceServers' in raw
      ? [raw.iceServers].flat()
      : [raw];
  const servers: RTCIceServer[] = [];
  for (const item of list) {
    if (typeof item !== 'object' || item === null || !('urls' in item)) continue;
    const entry = item as { urls: unknown; username?: unknown; credential?: unknown };
    const urls = [entry.urls]
      .flat()
      .filter((u): u is string => typeof u === 'string' && /^turns?:/.test(u));
    if (urls.length === 0) continue;
    servers.push({
      urls,
      ...(typeof entry.username === 'string' ? { username: entry.username } : {}),
      ...(typeof entry.credential === 'string' ? { credential: entry.credential } : {}),
    });
  }
  if (servers.length === 0) throw new Error('no turn: or turns: address in the pasted text');
  return servers;
}

function describeRelay(relay: Relay, sentInLink: boolean | null): string {
  if (relay.servers.length === 0) return 'none';
  const urls = relay.servers.reduce((n, s) => n + [s.urls].flat().length, 0);
  const parts = [
    `${urls} TURN addresses`,
    relay.only ? 'relay ONLY' : 'direct first, relay as backup',
  ];
  if (sentInLink !== null)
    parts.push(sentInLink ? 'sent to the guest in the link' : 'not sent to the guest');
  return parts.join(', ');
}

// ---------------------------------------------------------------- DOM helpers

const app = must(document.getElementById('app'));

function must<T>(value: T | null): T {
  if (value === null) throw new Error('missing element');
  return value;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const stateEl = el('span', { id: 'state', textContent: 'not started' });
const resultsTable = el('table');
const logEl = el('div', { id: 'log' });
const chatEl = el('div', { id: 'chat' });

function log(text: string): void {
  const t = ((performance.now() - pageStart) / 1000).toFixed(2).padStart(6);
  logEl.textContent += `${t}s  ${text}\n`;
  logEl.scrollTop = logEl.scrollHeight;
}

function setResult(key: string, value: string): void {
  results[key] = value;
  resultsTable.replaceChildren(
    ...Object.entries(results).map(([k, v]) =>
      el('tr', {}, el('td', { textContent: k }), el('td', { textContent: v })),
    ),
  );
}

function setState(text: string, kind: '' | 'ok' | 'bad' = ''): void {
  stateEl.textContent = text;
  stateEl.className = kind;
}

async function copy(text: string, button: HTMLButtonElement): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied ✓';
  } catch {
    button.textContent = 'Copy failed: select the text by hand';
  }
  setTimeout(() => {
    button.textContent = button.dataset.label ?? 'Copy';
  }, 2000);
}

function copyButton(label: string, text: () => string): HTMLButtonElement {
  const b = el('button', { textContent: label });
  b.dataset.label = label;
  b.onclick = () => void copy(text(), b);
  return b;
}

function shareButton(text: () => string): HTMLButtonElement | string {
  if (typeof navigator.share !== 'function') return '';
  const b = el('button', { textContent: 'Share…' });
  b.onclick = () => void navigator.share({ text: text() }).catch(() => undefined);
  return b;
}

function shortUa(): string {
  const ua = navigator.userAgent;
  const browser =
    /Firefox\/\d+/.exec(ua)?.[0] ??
    /Edg\/\d+/.exec(ua)?.[0] ??
    /Chrome\/\d+/.exec(ua)?.[0] ??
    /Version\/[\d.]+ .*Safari/.exec(ua)?.[0] ??
    'unknown';
  const os =
    /Android [\d.]+|iPhone OS [\d_]+|iPad|Mac OS X [\d_]+|Windows NT [\d.]+|Linux/.exec(ua)?.[0] ??
    'unknown';
  return `${browser} on ${os}`;
}

// ---------------------------------------------------------------- WebRTC

/** The candidates a description carries, by type and address kind, e.g. "srflx udp (IPv6) ×1". No address is shown. */
function describeCandidates(sdp: string): string {
  const counts = new Map<string, number>();
  for (const line of sdp.split(/\r?\n/)) {
    const m = /^a=candidate:\S+ \d+ (\S+) \d+ (\S+) \d+ typ (\S+)/.exec(line);
    if (m === null) continue;
    const key = `${m[3]} ${m[1]?.toLowerCase()} ${addressKind(m[2] ?? '')}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (counts.size === 0) return 'NONE';
  return [...counts].map(([k, n]) => `${k} ×${n}`).join(', ');
}

/** Every candidate pair ICE tried, with its state and how many checks got an answer. */
async function pairReport(pc: RTCPeerConnection): Promise<string> {
  const stats = await pc.getStats();
  const kind = (id: string): string => {
    const c = stats.get(id);
    if (c === undefined) return '?';
    return `${c.candidateType ?? '?'} ${addressKind(typeof c.address === 'string' ? c.address : '')}`;
  };
  const lines: string[] = [];
  stats.forEach((r) => {
    if (r.type !== 'candidate-pair') return;
    lines.push(
      `${kind(r.localCandidateId)} → ${kind(r.remoteCandidateId)}: ${r.state}, checks sent ${r.requestsSent ?? 0}, answers ${r.responsesReceived ?? 0}, checks received ${r.requestsReceived ?? 0}`,
    );
  });
  return lines.length === 0 ? 'no pairs at all' : lines.join(' | ');
}

/** The kind of an address, never the address itself, so a screenshot of the log is safe to share. */
function addressKind(address: string | null): string {
  if (address === null || address === '') return '';
  if (address.endsWith('.local')) return '(hidden local name)';
  return address.includes(':') ? '(IPv6)' : '(IPv4)';
}

function newPeer(relay: Relay): RTCPeerConnection {
  const pc = new RTCPeerConnection({
    iceServers: [...ICE_SERVERS, ...relay.servers],
    iceTransportPolicy: relay.only ? 'relay' : 'all',
  });
  pc.addEventListener('icecandidateerror', (e) => {
    // A wrong or expired relay login shows here (401). The URL is the server's, never the player's address.
    const msg = `${e.url}: ${e.errorCode} ${e.errorText}`;
    log(`address error: ${msg}`);
    if (/^turns?:/.test(e.url)) {
      const seen = new Set((results['relay errors'] ?? '').split(' | ').filter(Boolean));
      seen.add(msg);
      setResult('relay errors', [...seen].join(' | '));
    }
  });
  pc.onconnectionstatechange = () => {
    log(`connection: ${pc.connectionState}`);
    const kind =
      pc.connectionState === 'connected' ? 'ok' : pc.connectionState === 'failed' ? 'bad' : '';
    setState(pc.connectionState, kind);
    setResult('connection state', pc.connectionState);
    if (pc.connectionState === 'connected') void showPair(pc);
    if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
      if (connectClickedAt !== null) {
        setResult(
          `time from pasting the reply to ${pc.connectionState}`,
          `${Math.round(performance.now() - connectClickedAt)} ms`,
        );
      }
      const state = pc.connectionState;
      void pairReport(pc).then((r) => {
        // Chrome may forget the pairs once ICE fails: fall back on the last list seen while checking.
        setResult(
          `pairs tried (at ${state})`,
          r === 'no pairs at all' ? `${lastPairs} (last seen while checking)` : r,
        );
      });
    }
  };
  pc.oniceconnectionstatechange = () => log(`ice: ${pc.iceConnectionState}`);
  const watcher = setInterval(() => {
    if (pc.connectionState === 'connected' || pc.connectionState === 'closed') return;
    void pairReport(pc).then((r) => {
      if (r !== 'no pairs at all') lastPairs = r;
    });
  }, 2000);
  pc.addEventListener('connectionstatechange', () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') clearInterval(watcher);
  });
  pc.onicegatheringstatechange = () => log(`gathering: ${pc.iceGatheringState}`);
  return pc;
}

/**
 * Waits until ICE gathering completes, or until the public address (and the relay address, when a relay is set) is in and no new
 * address came for `GATHER_QUIET_MS`, or the timeout. Counts the candidates by type.
 */
function gather(pc: RTCPeerConnection, startedAt: number, relay: Relay): Promise<Gathered> {
  return new Promise((resolve) => {
    const types: Record<string, number> = {};
    let firstSrflxMs: number | null = null;
    let firstRelayMs: number | null = null;
    let done = false;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const finish = (end: Gathered['end']) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(quiet);
      resolve({
        sdp: pc.localDescription?.sdp ?? '',
        ms: Math.round(performance.now() - startedAt),
        end,
        firstSrflxMs,
        firstRelayMs,
        types,
      });
    };
    const timer = setTimeout(() => finish('timeout'), GATHER_TIMEOUT_MS);
    // Enough to stop early: a public or relay address. A broken relay must not hold the page for 15 s, so with a relay set but
    // not answered yet the quiet wait is longer instead of endless.
    const enough = () => firstSrflxMs !== null || firstRelayMs !== null;
    const quietMs = () =>
      relay.servers.length > 0 && firstRelayMs === null ? 2 * GATHER_QUIET_MS : GATHER_QUIET_MS;
    pc.addEventListener('icecandidate', (e) => {
      if (e.candidate === null) return finish('complete');
      if (e.candidate.candidate === '') return;
      const type = e.candidate.type ?? 'unknown';
      types[type] = (types[type] ?? 0) + 1;
      const now = Math.round(performance.now() - startedAt);
      if (type === 'srflx' && firstSrflxMs === null) firstSrflxMs = now;
      if (type === 'relay' && firstRelayMs === null) firstRelayMs = now;
      log(`candidate: ${type} ${e.candidate.protocol ?? ''} ${addressKind(e.candidate.address)}`);
      clearTimeout(quiet);
      if (enough()) quiet = setTimeout(() => finish('quiet'), quietMs());
    });
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') finish('complete');
    });
  });
}

/** In relay-only mode, no relay address means the relay settings are wrong or expired: say so instead of waiting forever. */
function relayGaveNothing(relay: Relay, g: Gathered): boolean {
  if (!relay.only || g.firstRelayMs !== null) return false;
  setState(
    'the relay gave no address: the relay settings are wrong or expired (see "relay errors")',
    'bad',
  );
  return true;
}

async function recordGathering(side: 'offer' | 'answer', g: Gathered, code: string): Promise<void> {
  const typeList =
    Object.entries(g.types)
      .map(([t, n]) => `${t} ×${n}`)
      .join(', ') || 'none';
  const endNote =
    g.end === 'timeout'
      ? ' (TIMED OUT, sent what it had)'
      : g.end === 'quiet'
        ? ' (stopped early: no new address for a few seconds)'
        : '';
  setResult(`${side}: gathering time`, `${g.ms} ms${endNote}`);
  if (g.firstSrflxMs !== null)
    setResult(`${side}: first public-address (srflx) candidate`, `${g.firstSrflxMs} ms`);
  if (g.firstRelayMs !== null) setResult(`${side}: first relay candidate`, `${g.firstRelayMs} ms`);
  setResult(`${side}: candidates`, typeList);
  const essential = essentialSdp(g.sdp);
  const essentialCode = await encode(essential);
  setResult(
    `${side}: size`,
    `raw SDP ${g.sdp.length} chars → compressed code ${code.length} chars (essential lines only: ${essential.length} → ${essentialCode.length})`,
  );
}

async function showPair(pc: RTCPeerConnection): Promise<void> {
  const pair = await selectedPair(pc);
  if (pair === null) {
    setResult('chosen path', 'unknown (no stats)');
    return;
  }
  const direct = pair.local !== 'relay' && pair.remote !== 'relay';
  setResult(
    'chosen path',
    `local ${pair.local} ↔ remote ${pair.remote}, ${pair.protocol}${pair.networkType ? `, ${pair.networkType}` : ''} (${direct ? 'direct' : 'relayed'})`,
  );
}

async function selectedPair(pc: RTCPeerConnection): Promise<Pair | null> {
  const stats = await pc.getStats();
  let pairId: string | undefined;
  stats.forEach((r) => {
    if (r.type === 'transport' && typeof r.selectedCandidatePairId === 'string')
      pairId = r.selectedCandidatePairId;
  });
  if (pairId === undefined) {
    // Firefox marks the pair itself.
    stats.forEach((r) => {
      if (
        r.type === 'candidate-pair' &&
        (r.selected === true || (r.nominated === true && r.state === 'succeeded'))
      )
        pairId = r.id;
    });
  }
  if (pairId === undefined) return null;
  const pair = stats.get(pairId);
  const local = stats.get(pair?.localCandidateId);
  const remote = stats.get(pair?.remoteCandidateId);
  return {
    local: local?.candidateType ?? '?',
    remote: remote?.candidateType ?? '?',
    protocol: local?.protocol ?? '?',
    networkType: local?.networkType === 'unknown' ? '' : (local?.networkType ?? ''),
  };
}

function wireChannel(dc: RTCDataChannel, pc: RTCPeerConnection): void {
  let pinger: ReturnType<typeof setInterval> | undefined;
  dc.onopen = () => {
    log('data channel open');
    setState('connected — data channel open', 'ok');
    if (connectClickedAt !== null) {
      setResult(
        'time from pasting the reply to open',
        `${Math.round(performance.now() - connectClickedAt)} ms`,
      );
    }
    void showPair(pc);
    chatBox.hidden = false;
    pinger = setInterval(
      () => dc.send(JSON.stringify({ k: 'ping', t: performance.now() })),
      PING_EVERY_MS,
    );
  };
  dc.onclose = () => {
    log('data channel closed');
    setState('closed', 'bad');
    clearInterval(pinger);
  };
  dc.onmessage = (e) => {
    const msg = JSON.parse(String(e.data)) as { k: string; t?: number; text?: string };
    if (msg.k === 'ping') dc.send(JSON.stringify({ k: 'pong', t: msg.t }));
    else if (msg.k === 'pong' && typeof msg.t === 'number') recordRtt(performance.now() - msg.t);
    else if (msg.k === 'msg') addChat('them', msg.text ?? '');
  };
  sendButton.onclick = () => {
    const text = chatInput.value.trim();
    if (text === '' || dc.readyState !== 'open') return;
    dc.send(JSON.stringify({ k: 'msg', text }));
    addChat('me', text);
    chatInput.value = '';
  };
  chatInput.onkeydown = (e) => {
    if (e.key === 'Enter') sendButton.click();
  };
}

function recordRtt(ms: number): void {
  rtts.push(ms);
  const sorted = [...rtts].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  setResult(
    'round trip (ping)',
    `last ${ms.toFixed(1)} ms · median ${median.toFixed(1)} · min ${(sorted[0] ?? 0).toFixed(1)} · max ${(sorted.at(-1) ?? 0).toFixed(1)} · ${rtts.length} pings`,
  );
}

const chatInput = el('input', { type: 'text', placeholder: 'Type a message' });
const sendButton = el('button', { textContent: 'Send' });
const chatBox = el(
  'div',
  { hidden: true },
  el('h2', { textContent: 'Messages' }),
  chatEl,
  el('div', { className: 'row' }, chatInput, sendButton),
);

function addChat(who: string, text: string): void {
  chatEl.textContent += `${who}: ${text}\n`;
  chatEl.scrollTop = chatEl.scrollHeight;
}

// ---------------------------------------------------------------- the two roles

function commonPanels(role: Role): Node[] {
  setResult('role', role);
  setResult('browser', shortUa());
  const summary = () =>
    ['P2P spike results', ...Object.entries(results).map(([k, v]) => `- ${k}: ${v}`)].join('\n');
  return [
    chatBox,
    el('h2', {}, 'Status: ', stateEl),
    resultsTable,
    el('p', {}, copyButton('Copy results', summary)),
    el('h2', { textContent: 'Log' }),
    logEl,
  ];
}

function hostPage(): void {
  const relayBox = el('textarea', {
    placeholder: 'Optional: paste the relay settings here (the text the relay command printed)',
  });
  const relayOnly = el('input', { type: 'checkbox' });
  const relayInLink = el('input', { type: 'checkbox', checked: true });
  const relayStep = el(
    'details',
    {},
    el('summary', { textContent: 'Relay (TURN) settings, optional' }),
    relayBox,
    el('label', {}, relayOnly, ' Use only the relay (to prove it works, even on the same Wi-Fi)'),
    el('br'),
    el('label', {}, relayInLink, ' Put the relay settings in the invite link too (test only)'),
  );
  const start = el('button', { textContent: '1. Create an invite link' });
  const linkBox = el('textarea', { readOnly: true });
  const linkStep = el(
    'div',
    { hidden: true },
    el('h2', { textContent: '2. Send this link to your friend' }),
    linkBox,
  );
  const replyBox = el('textarea', { placeholder: 'Paste the reply code here' });
  const connect = el('button', { textContent: '4. Connect' });
  const replyStep = el(
    'div',
    { hidden: true },
    el('h2', { textContent: '3. Paste the reply code your friend sends back' }),
    replyBox,
    connect,
  );
  app.append(relayStep, start, linkStep, replyStep, ...commonPanels('host'));

  start.onclick = async () => {
    let relay = NO_RELAY;
    if (relayBox.value.trim() !== '') {
      try {
        relay = { servers: parseRelay(relayBox.value), only: relayOnly.checked };
      } catch (err) {
        setState(`those relay settings did not work: ${String(err)}`, 'bad');
        return;
      }
    }
    const sendRelay = relay.servers.length > 0 && relayInLink.checked;
    setResult('relay', describeRelay(relay, relay.servers.length > 0 ? sendRelay : null));
    start.disabled = true;
    relayStep.open = false;
    setState('collecting addresses…');
    const pc = newPeer(relay);
    const dc = pc.createDataChannel('game');
    wireChannel(dc, pc);
    const t0 = performance.now();
    await pc.setLocalDescription(await pc.createOffer());
    const g = await gather(pc, t0, relay);
    if (relayGaveNothing(relay, g)) return;
    const payload: InvitePayload = { s: g.sdp, r: relay.servers, p: relay.only };
    const code = await encode(sendRelay ? JSON.stringify(payload) : g.sdp);
    const link = `${location.origin}${location.pathname}${OFFER_PREFIX}${code}`;
    await recordGathering('offer', g, code);
    setResult('invite link length', `${link.length} chars`);
    linkBox.value = link;
    inviteShownAt = performance.now();
    linkStep.append(
      copyButton('Copy link', () => link),
      shareButton(() => link),
    );
    linkStep.hidden = false;
    replyStep.hidden = false;
    setState('waiting for the reply code');

    connect.onclick = async () => {
      try {
        const sdp = await decode(replyBox.value);
        connectClickedAt = performance.now();
        setResult('reply: candidates (what the guest sent)', describeCandidates(sdp));
        setResult(
          'wait between the invite and the reply',
          `${Math.round((connectClickedAt - inviteShownAt) / 1000)} s`,
        );
        await pc.setRemoteDescription({ type: 'answer', sdp });
        connect.disabled = true;
        setState('connecting…');
        log('reply code accepted');
      } catch (err) {
        setState(`that reply code did not work: ${String(err)}`, 'bad');
      }
    };
  };
}

async function guestPage(code: string): Promise<void> {
  const replyBox = el('textarea', { readOnly: true });
  const replyStep = el(
    'div',
    { hidden: true },
    el('h2', { textContent: 'Send this reply code back to your friend' }),
    replyBox,
  );
  app.append(replyStep, ...commonPanels('guest'));
  setResult('invite link length', `${location.href.length} chars`);
  setState('reading the invite…');
  try {
    const text = await decode(code);
    let offer = text;
    let relay = NO_RELAY;
    if (text.startsWith('{')) {
      const payload = JSON.parse(text) as InvitePayload;
      offer = payload.s;
      relay = { servers: payload.r, only: payload.p };
    }
    setResult('relay', describeRelay(relay, null));
    setResult('invite: candidates (what the host sent)', describeCandidates(offer));
    const pc = newPeer(relay);
    pc.ondatachannel = (e) => wireChannel(e.channel, pc);
    await pc.setRemoteDescription({ type: 'offer', sdp: offer });
    const t0 = performance.now();
    await pc.setLocalDescription(await pc.createAnswer());
    const g = await gather(pc, t0, relay);
    if (relayGaveNothing(relay, g)) return;
    const reply = await encode(g.sdp);
    await recordGathering('answer', g, reply);
    replyBox.value = reply;
    replyStep.append(
      copyButton('Copy reply code', () => reply),
      shareButton(() => reply),
    );
    replyStep.hidden = false;
    setState('waiting for your friend to paste the reply code');
  } catch (err) {
    setState(`this invite link did not work: ${String(err)}`, 'bad');
  }
}

pageStart = performance.now();
let hiddenAt: number | null = null;
let longestHiddenMs = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = performance.now();
    log('page hidden (another app or tab in front)');
  } else if (hiddenAt !== null) {
    const ms = performance.now() - hiddenAt;
    longestHiddenMs = Math.max(longestHiddenMs, ms);
    hiddenAt = null;
    log(`page visible again after ${(ms / 1000).toFixed(1)} s`);
    setResult('longest time the page was hidden', `${(longestHiddenMs / 1000).toFixed(1)} s`);
  }
});
if (location.hash.startsWith(OFFER_PREFIX))
  void guestPage(location.hash.slice(OFFER_PREFIX.length));
else hostPage();
