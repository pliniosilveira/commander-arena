import { afterEach, describe, expect, test, vi } from 'vitest';
import { DEFEAT, VICTORY } from '../src/ui/panels/game-end-score';

/** A window with an empty localStorage, and an AudioContext that records notes and cuts. */
function fakeBrowser() {
  const log = { notes: 0, cuts: 0 };
  const node = () => ({ connect: (d: unknown) => d, disconnect: () => log.cuts++ });
  const param = () => ({
    value: 0,
    setValueAtTime: () => undefined,
    linearRampToValueAtTime: () => undefined,
    exponentialRampToValueAtTime: () => undefined,
  });
  class FakeAudioContext {
    state = 'running';
    currentTime = 0;
    destination = {};
    createOscillator = () => ({
      ...node(),
      type: 'sine',
      frequency: param(),
      start: () => log.notes++,
      stop: () => undefined,
    });
    createGain = () => ({ ...node(), gain: param() });
    createBiquadFilter = () => ({ ...node(), type: 'lowpass', frequency: param() });
  }
  vi.stubGlobal('window', { localStorage: { getItem: () => null, setItem: () => undefined } });
  vi.stubGlobal('AudioContext', FakeAudioContext);
  return log;
}

async function load() {
  vi.resetModules();
  return import('../src/ui/panels/game-end-music');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the end-game music', () => {
  test('a win and a loss play their own piece, a draw plays none', async () => {
    const log = fakeBrowser();
    const music = await load();
    music.playEndMusic('win');
    expect(log.notes).toBe(VICTORY.length);
    music.playEndMusic('lose');
    expect(log.notes).toBe(VICTORY.length + DEFEAT.length);
    music.playEndMusic('draw');
    expect(log.notes).toBe(VICTORY.length + DEFEAT.length);
  });

  test('switching it off cuts the piece that is playing and plays no other', async () => {
    const log = fakeBrowser();
    const music = await load();
    music.playEndMusic('win');
    music.setEndMusic(false);
    expect(log.cuts).toBe(1);
    music.playEndMusic('lose');
    expect(log.notes).toBe(VICTORY.length);
  });
});
