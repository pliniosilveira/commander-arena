import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// "The next time a [red] source of your choice would deal damage to you this turn, prevent that damage." (the Circles and Runes of Protection, Invulnerability, Righteous Aura; CR 609.7a, 615.8,
// 615.5, 615.1): the controller chooses a source as the effect resolves and the next damage that source would deal to them this turn is prevented. A color limits the sources that can be chosen
// (CR 105.1); "You gain life equal to the damage prevented this way" (Reverse Damage) is the additional effect of the prevention.
describe('reads the wordings', () => {
  it.each([
    [
      'Instant',
      'The next time a source of your choice would deal damage to you this turn, prevent that damage.',
    ],
    [
      'Enchantment',
      '{1}: The next time a white source of your choice would deal damage to you this turn, prevent that damage.',
    ],
    [
      'Enchantment',
      '{1}: The next time a blue source of your choice would deal damage to you this turn, prevent that damage.',
    ],
    [
      'Enchantment',
      '{W}, Pay 2 life: The next time a source of your choice would deal damage to you this turn, prevent that damage.',
    ],
    [
      'Instant',
      'The next time a source of your choice would deal damage to you this turn, prevent that damage. You gain life equal to the damage prevented this way.',
    ],
  ])('%s: %s', (type, text) => {
    const card = parsed('SYNTHETIC Reader', type, text, { manaCost: '{1}{W}' });
    expect(JSON.stringify(card)).toContain('"damageSource":true');
  });
});

const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 12 }, () => 'Island');

const CIRCLE = parsed(
  'SYNTHETIC Circle of Red',
  'Enchantment',
  '{1}: The next time a red source of your choice would deal damage to you this turn, prevent that damage.',
  { manaCost: '{2}{W}' },
);
const REVERSE = parsed(
  'SYNTHETIC Reverse',
  'Instant',
  'The next time a source of your choice would deal damage to you this turn, prevent that damage. You gain life equal to the damage prevented this way.',
  { manaCost: '{W}' },
);

/** Seat 0 has a Bolt and Bears; seat 1 has the cards under test. */
const game = (extra: (b: ReturnType<typeof scenario>) => void) => {
  const b = scenario()
    .define(CIRCLE)
    .define(REVERSE)
    .seat(0)
    .library(...FILLER)
    .battlefield('Mountain')
    .battlefield(BEARS, { label: 'bears' })
    .hand(BOLT)
    .seat(1)
    .library(...FILLER)
    .hand(REVERSE.name)
    .battlefield('Plains', 'Plains');
  extra(b);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('the colored shield (Circle of Protection)', () => {
  const withCircle = () =>
    game((b) => {
      b.battlefield(CIRCLE.name, { label: 'circle' });
    });

  test('a red source can be chosen, and its damage to you is prevented once', () => {
    const g = withCircle();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.act(0).pass();
    g.act(1).activate('circle', { ability: 0, pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('choosePermanent');
    g.act(1).choosePermanents({ name: BOLT, zone: 'stack', seat: 0 });
    g.passAll();
    g.expect.life(1, 40);
    g.expect.invariants();
  });

  test('a source that is not red cannot be chosen', () => {
    const g = withCircle();
    g.act(0).pass();
    g.act(1).activate('circle', { ability: 0, pay: true });
    g.passAll();
    expect(() => g.act(1).choosePermanents('bears')).toThrow();
  });
});

describe('the shield that gains life (Reverse Damage)', () => {
  test('the damage to you is prevented and you gain that much life', () => {
    const g = game((b) => {
      b.battlefield('Plains');
    });
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.act(0).pass();
    g.act(1).cast(REVERSE.name, { pay: true });
    g.passAll();
    g.act(1).choosePermanents({ name: BOLT, zone: 'stack', seat: 0 });
    g.passAll();
    g.expect.life(1, 43);
    g.expect.invariants();
  });
});
