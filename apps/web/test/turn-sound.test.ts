import { afterEach, describe, expect, test, vi } from 'vitest';

const KEY = 'commander-arena.turn-sound';

/** A window with a localStorage holding `stored`, and an AudioContext that records each note. */
function fakeBrowser(stored: Map<string, string>) {
  const notes: number[] = [];
  class FakeAudioContext {
    state = 'running';
    currentTime = 0;
    destination = {};
    resume() {
      return Promise.resolve();
    }
    createOscillator() {
      const osc = {
        type: 'sine',
        frequency: { value: 0 },
        connect: (g: unknown) => g,
        start: () => notes.push(osc.frequency.value),
        stop: () => undefined,
      };
      return osc;
    }
    createGain() {
      const ramp = () => undefined;
      const gain = {
        gain: {
          setValueAtTime: ramp,
          linearRampToValueAtTime: ramp,
          exponentialRampToValueAtTime: ramp,
        },
        connect: (d: unknown) => d,
      };
      return gain;
    }
  }
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => stored.set(k, v),
    },
  });
  vi.stubGlobal('AudioContext', FakeAudioContext);
  return notes;
}

/** The module fresh, so it reads the stored choice again. */
async function load() {
  vi.resetModules();
  return import('../src/ui/panels/turn-sound');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the turn sound', () => {
  test('on by default: two rising notes for your turn, one lower note for an opponent', async () => {
    const notes = fakeBrowser(new Map());
    const sound = await load();
    sound.playTurnChime(true);
    expect(notes).toEqual([659.25, 987.77]);
    sound.playTurnChime(false);
    expect(notes).toEqual([659.25, 987.77, 392]);
  });

  test('switched off it is silent, and the choice is remembered', async () => {
    const stored = new Map<string, string>();
    const notes = fakeBrowser(stored);
    const sound = await load();
    sound.setTurnSound(false);
    expect(stored.get(KEY)).toBe('off');
    sound.playTurnChime(true);
    expect(notes).toEqual([]);
    // A new visit reads the stored choice.
    const again = await load();
    again.playTurnChime(true);
    expect(notes).toEqual([]);
  });
});
