/**
 * The web side of bargain (CR 702.166a) and of a card a search exiles face down (CR 406.3), as pure models, no DOM: the words of the optional sacrifice, and log lines that name no card.
 */
import type { ChoosePermanentDecision, GameEvent, GameState } from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { describeEvents } from '../src/game/describe';
import { choosePermanentPrompt, permanentsDetail } from '../src/ui/decisions/permanents';

const QUESTION = {
  id: 'd1',
  kind: 'choosePermanent',
  seat: 0,
  purpose: 'sacrifice',
  source: 'o1',
  min: 0,
  max: 1,
  legal: ['o2'],
  forCost: true,
  bargain: true,
} as unknown as ChoosePermanentDecision;

test('the question says the sacrifice is bargain and optional', () => {
  const index = new Map([['o1', { id: 'o1', name: 'Search Spell' }]]) as unknown as Parameters<
    typeof choosePermanentPrompt
  >[1];
  expect(choosePermanentPrompt(QUESTION, index)).toBe(
    'Bargain Search Spell: you may sacrifice an artifact, enchantment or token.',
  );
  expect(permanentsDetail([], QUESTION)).toBe(
    'Click a permanent to sacrifice, or Confirm to cast without bargaining.',
  );
});

const state = (objects: Record<string, unknown>) =>
  ({
    objects,
    cards: { c1: { definition: 'd1' } },
    definitions: { d1: { name: 'Secret Card' } },
    stack: [],
    lki: {},
    pending: null,
    seats: [{}, {}],
    turn: { activeSeat: 0 },
  }) as unknown as GameState;

const hidden = { card: 'c1', token: null, owner: 0, exiledFaceDown: true, stack: null };

test('the log names no card that a search exiles face down, or that goes to a hand from there', () => {
  const exiled = describeEvents(
    [
      { kind: 'librarySearched', seat: 0, found: 1 },
      { kind: 'zoneChanged', from: 'o1', to: 'o2', fromZone: 'library', toZone: 'exile' },
    ] as unknown as GameEvent[],
    state({}),
    state({ o2: hidden }),
    1,
  );
  const toHand = describeEvents(
    [
      { kind: 'zoneChanged', from: 'o2', to: 'o3', fromZone: 'exile', toZone: 'hand' },
    ] as unknown as GameEvent[],
    state({ o2: hidden }),
    state({ o3: { ...hidden, exiledFaceDown: undefined } }),
    1,
  );
  const texts = [...exiled, ...toHand].map((l) => l.text);
  expect(texts.join(' ')).not.toContain('Secret Card');
  expect(texts).toContain('A face-down card is put into a hand.');
  expect(texts.some((t) => /exiled face down from .*library\./.test(t))).toBe(true);
  expect(texts.join(' ')).not.toContain('top of');
});
