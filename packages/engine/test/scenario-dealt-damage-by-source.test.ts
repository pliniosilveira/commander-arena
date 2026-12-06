// "Whenever a creature dealt damage by this creature this turn dies" (Vampiric Dragon, Markov Enforcer; CR 120.3, 400.7, 603.10a).
// The card is SYNTHETIC (src/cards/fixtures/synthetic-hosts-misc.ts).
import { describe, expect, test } from 'vitest';
import { SUPPORTED_FEATURES, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const LIBRARY = Array.from({ length: 12 }, () => 'Plains');
const DRAKE = 'SYNTHETIC Sanguine Drake';
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears'; // 2/2

const board = () =>
  scenario({ seats: 3 })
    .seat(0)
    .library(...LIBRARY)
    .hand(BOLT)
    .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
    .battlefield(DRAKE, { label: 'drake' })
    .battlefield(DRAKE, { label: 'twin' })
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS, { label: 'bears' })
    .seat(2)
    .library(...LIBRARY)
    .battlefield(BEARS, { label: 'theirs2' })
    .at('precombatMain', { active: 0 })
    .build();

type Game = ReturnType<typeof board>;
const counters = (g: Game, ref: string) => g.state.objects[g.id(ref)]?.counters['+1/+1'] ?? 0;
const ping = (g: Game, by: string, target: string) => {
  g.act(0).activate(by, { targets: [target], pay: true });
  g.passAll();
};

describe('a creature dealt damage by this creature this turn dies (CR 120.3, 603.10a)', () => {
  test('the card is valid and the filter is a listed feature', () => {
    expect(validateCard(syntheticCard(DRAKE))).toEqual([]);
    expect(SUPPORTED_FEATURES.selectorKinds).toContain('dealtDamageBySourceThisTurn');
  });

  test('the source killed it with its own damage: it gets the counter', () => {
    const g = board();
    ping(g, 'drake', 'bears');
    expect(counters(g, 'drake')).toBe(0);
    ping(g, 'drake', 'bears');
    expect(g.state.objects[g.id('bears')]?.zone).toBe('graveyard');
    expect(counters(g, 'drake')).toBe(1);
  });

  test('another source finished it after the source dealt damage this turn: it still counts', () => {
    const g = board();
    ping(g, 'drake', 'bears');
    g.act(0).cast(BOLT, { targets: ['bears'], pay: true });
    g.passAll();
    expect(g.state.objects[g.id('bears')]?.zone).toBe('graveyard');
    expect(counters(g, 'drake')).toBe(1);
  });

  test('a creature killed by other damage only, never dealt damage by the source: no counter', () => {
    const g = board();
    g.act(0).cast(BOLT, { targets: ['bears'], pay: true });
    g.passAll();
    expect(g.state.objects[g.id('bears')]?.zone).toBe('graveyard');
    expect(counters(g, 'drake')).toBe(0);
  });

  test('only the source that dealt the damage triggers, not a twin of it (three seats)', () => {
    const g = board();
    ping(g, 'drake', 'theirs2');
    g.act(0).cast(BOLT, { targets: ['theirs2'], pay: true });
    g.passAll();
    expect(g.state.objects[g.id('theirs2')]?.zone).toBe('graveyard');
    expect(counters(g, 'drake')).toBe(1);
    expect(counters(g, 'twin')).toBe(0);
  });

  test('the damage is not remembered into the next turn', () => {
    const g = board();
    ping(g, 'drake', 'bears');
    expect(g.state.turnLog.damagedObjectsBy?.length).toBe(1);
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.turnLog.damagedObjectsBy ?? []).toEqual([]);
  });
});
