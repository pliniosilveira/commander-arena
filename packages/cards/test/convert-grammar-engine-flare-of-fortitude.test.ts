// Flare of Fortitude (top-1000 commander cards, group G1), the REAL card of the golden corpus imported through the grammar only and played through applyAction.
// "You may sacrifice a nontoken white creature rather than pay this spell's mana cost. Until end of turn, your life total can't change, and permanents you control gain hexproof and
// indestructible." The permanents are the ones the controller has as the spell resolves; one that comes later is not affected.
// Pins: CR 611.2a (a continuous effect from a resolving spell lasts for the stated duration), CR 611.2c (a continuous effect that modifies characteristics affects only the objects it
// affected at that time), CR 118.9 (alternative costs), CR 702.11 (Hexproof), CR 702.12 (Indestructible), CR 119.7 and 119.8 (no life gain, no life loss).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const FLARE = real('Flare of Fortitude');
const ZEALOT = parsed('SYNTHETIC White Zealot', 'Creature — Human', '', {
  manaCost: '{1}{W}',
  power: '2',
  toughness: '2',
  colors: ['W'],
});
const TOKEN_MAKER = parsed(
  'SYNTHETIC Soldier Maker',
  'Instant',
  'Create a 1/1 white Soldier creature token.',
  { manaCost: '{W}', colors: ['W'] },
);
const HEAL = parsed('SYNTHETIC Heal Five', 'Instant', 'You gain 5 life.', {
  manaCost: '{W}',
  colors: ['W'],
});
const DOOM = parsed('SYNTHETIC Doom Blade', 'Instant', 'Destroy target creature.', {
  manaCost: '{B}',
  colors: ['B'],
});

const build = (seats = 3) => {
  const b = scenario({ seats })
    .define(FLARE)
    .define(ZEALOT)
    .define(TOKEN_MAKER)
    .define(HEAL)
    .define(DOOM)
    .seat(0)
    .hand(FLARE.name, HEAL.name, TOKEN_MAKER.name)
    .battlefield(
      ZEALOT.name,
      'Grizzly Bears',
      'Plains',
      'Plains',
      'Plains',
      'Plains',
      'Plains',
      'Plains',
    )
    .library('Island', { count: 8 });
  for (let s = 1; s < seats; s += 1) {
    b.seat(s as 1 | 2 | 3)
      .hand(DOOM.name, 'Lightning Bolt')
      .battlefield('Swamp', 'Swamp', 'Mountain', 'Mountain', 'Island')
      .library('Island', { count: 8 });
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('Flare of Fortitude', () => {
  test('the grammar reads the spell as a life total lock and two keyword grants for the permanents you control, until end of turn', () => {
    expect(FLARE.faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'preventPlayerLifeTotalChange',
          player: { kind: 'you' },
          duration: 'untilEndOfTurn',
        },
        {
          kind: 'grantKeyword',
          objects: { kind: 'each', filter: { zone: 'battlefield', controller: 'you' } },
          keyword: { kind: 'hexproof' },
          duration: 'untilEndOfTurn',
        },
        {
          kind: 'grantKeyword',
          objects: { kind: 'each', filter: { zone: 'battlefield', controller: 'you' } },
          keyword: { kind: 'indestructible' },
          duration: 'untilEndOfTurn',
        },
      ],
    });
  });

  test('the permanents you control gain hexproof and indestructible, the others do not (three seats)', () => {
    const g = build(3);
    g.act(0).cast(FLARE.name, { pay: true });
    g.passAll();
    g.expect.derived('Grizzly Bears', { keywords: ['hexproof', 'indestructible'] });
    g.expect.derived('Plains[0]', { keywords: ['hexproof', 'indestructible'] });
    g.expect.derived({ name: 'Island', zone: 'battlefield', seat: 1 }, { keywords: [] });
    g.expect.derived({ name: 'Island', zone: 'battlefield', seat: 2 }, { keywords: [] });
    g.expect.derived(ZEALOT.name, { keywords: ['hexproof', 'indestructible'] });
    g.expect.invariants();
  });

  test('your life total can’t change: damage and life gain do nothing, and an opponent is unaffected', () => {
    const g = build(3);
    g.act(0).cast(FLARE.name, { pay: true });
    g.passAll();
    g.act(0).cast(HEAL.name, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 40);
  });

  test('an opponent can’t target your creature with a destroy spell (hexproof), which they could before', () => {
    const before = build(3);
    before.act(0).pass();
    expect(before.act(1).try.cast(DOOM.name).ok).toBe(true);
    const g = build(3);
    g.act(0).cast(FLARE.name, { pay: true });
    g.passAll();
    g.act(0).pass();
    expect(g.act(1).try.cast(DOOM.name).ok).toBe(false);
  });

  test('a permanent that comes later is not affected: the group is fixed as the spell resolves', () => {
    const g = build(3);
    g.act(0).cast(FLARE.name, { pay: true });
    g.passAll();
    g.act(0).cast(TOKEN_MAKER.name, { pay: true });
    g.passAll();
    g.expect.derived('Soldier', { keywords: [] });
    g.expect.derived('Grizzly Bears', { keywords: ['hexproof', 'indestructible'] });
  });

  test('it ends with the turn', () => {
    const g = build(3);
    g.act(0).cast(FLARE.name, { pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.derived('Grizzly Bears', { keywords: [] });
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
  });

  test('cast by sacrificing a nontoken white creature, it costs no mana', () => {
    const g = build(3);
    g.act(0).cast(FLARE.name, { alternative: 'sacrificePermanents', pay: true });
    g.expect.zone(ZEALOT.name, 'graveyard', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.passAll();
    g.expect.derived('Grizzly Bears', { keywords: ['hexproof', 'indestructible'] });
    // The sacrificed creature is gone; the lands are all still untapped.
    g.expect.tapped('Plains[0]', false);
  });
});
