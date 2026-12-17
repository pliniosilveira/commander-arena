// "If a source you control would deal damage this turn to an opponent or a permanent an opponent controls, it deals triple that damage instead." (`multiplyDamageThisTurn`, the SYNTHETIC
// Triple Rite of src/cards/fixtures/synthetic-damage-bonus.ts). Pins: CR 614.1a (a replacement effect), CR 614.5 (one opportunity each: two resolutions give nine times), CR 120.3 (the same
// source deals the damage), CR 102.2 (an opponent is any other player: three seats), CR 611.2a (the turn only), CR 615.12 (the damage can't be prevented), CR 616.1.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const RITE = 'SYNTHETIC Triple Rite';
const BOLT = 'Lightning Bolt';
const V55 = 'SYNTHETIC Vanilla 5/5';
const SHIELD = 'SYNTHETIC Shield Two';
const LIBRARY = Array.from({ length: 12 }, () => 'Forest');
const hand = (name: string) => ({ name, zone: 'hand' as const, nth: 0 });

test('the card is valid', () => {
  expect(validateCard(syntheticCard(RITE))).toEqual([]);
});

const table = (spells: readonly string[], seats = 2, lands = 7) => {
  let b = scenario({ seats })
    .seat(0)
    .life(40)
    .library(...LIBRARY)
    .hand(...spells)
    .battlefield(...Array.from({ length: lands }, () => 'Mountain'), 'Grizzly Bears');
  b = b.battlefield(V55, { label: 'mine' });
  for (let s = 1; s < seats; s++) {
    b = b
      .seat(s)
      .life(40)
      .library(...LIBRARY)
      .battlefield(V55, { label: `theirs${s}` });
  }
  return b.at('precombatMain', { active: 0 }).build();
};

const rite = (g: ReturnType<typeof table>) => {
  g.act(0).cast(hand(RITE), { pay: true });
  g.passAll();
};
const bolt = (g: ReturnType<typeof table>, target: string | { player: number }) => {
  g.act(0).cast(hand(BOLT), { targets: [target], pay: true });
  g.passAll();
};

describe('multiplyDamageThisTurn', () => {
  test('damage to an opponent is tripled', () => {
    const g = table([RITE, BOLT]);
    rite(g);
    bolt(g, { player: 1 });
    g.expect.life(1, 31);
  });

  test("an opponent's permanent is dealt triple", () => {
    const g = table([RITE, BOLT]);
    rite(g);
    bolt(g, 'theirs1');
    // 9 damage kills the 5/5; the bolt's own 3 would not.
    g.expect.zone(V55, 'graveyard', { seat: 1 });
  });

  test('the controller and their own permanents are dealt the damage as it is', () => {
    const g = table([RITE, BOLT, BOLT]);
    rite(g);
    bolt(g, { player: 0 });
    g.expect.life(0, 37);
    bolt(g, 'mine');
    g.expect.damage('mine', 3);
  });

  test('two resolutions multiply by nine (CR 614.5)', () => {
    const g = table([RITE, RITE, BOLT], 2, 11);
    rite(g);
    rite(g);
    bolt(g, { player: 1 });
    g.expect.life(1, 13);
  });

  test('three seats: each opponent is dealt triple (CR 102.2)', () => {
    const g = table([RITE, BOLT, BOLT], 3);
    rite(g);
    bolt(g, { player: 1 });
    bolt(g, { player: 2 });
    g.expect.life(1, 31);
    g.expect.life(2, 31);
  });

  test("the damage can't be prevented, so a shield does not lower the tripled damage", () => {
    const g = scenario()
      .seat(0)
      .life(40)
      .library(...LIBRARY)
      .hand(RITE, SHIELD, BOLT)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Plains')
      .seat(1)
      .life(40)
      .library(...LIBRARY)
      .battlefield(V55, { label: 'theirs' })
      .at('precombatMain', { active: 0 })
      .build();
    rite(g);
    g.act(0).cast(hand(SHIELD), { targets: ['theirs'], pay: true });
    g.passAll();
    bolt(g, 'theirs');
    g.expect.zone(V55, 'graveyard', { seat: 1 });
  });

  test('it ends with the turn (CR 611.2a)', () => {
    const g = table([RITE, BOLT]);
    rite(g);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    bolt(g, { player: 1 });
    g.expect.life(1, 37);
  });
});

describe('the validator', () => {
  const card = (effect: Effect) =>
    singleFace({
      name: 'SYNTHETIC Test Rite',
      manaCost: ['R'],
      types: ['sorcery'],
      colors: ['R'],
      colorIdentity: ['R'],
      oracleText: 'test',
      spell: { effect },
    });
  const effect = (extra: Record<string, unknown>): Effect =>
    ({
      kind: 'multiplyDamageThisTurn',
      sources: { controller: 'you' },
      multiplier: 3,
      duration: 'untilEndOfTurn',
      ...extra,
    }) as Effect;

  test('a good effect has no issues', () => {
    expect(validateCard(card(effect({})))).toEqual([]);
  });

  test('a factor below 2, a source of any controller and another length are issues', () => {
    expect(validateCard(card(effect({ multiplier: 1 }))).length).toBeGreaterThan(0);
    expect(validateCard(card(effect({ multiplier: 2.5 }))).length).toBeGreaterThan(0);
    expect(validateCard(card(effect({ sources: {} }))).length).toBeGreaterThan(0);
    expect(validateCard(card(effect({ duration: 'permanent' }))).length).toBeGreaterThan(0);
  });
});
