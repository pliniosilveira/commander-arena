// "Each opponent chooses a creature they control. You gain control of those creatures." (Riches shape): `chooseObjects` with `perOpponent` and `byChoosingPlayer` (each opponent, in turn
// order, chooses one of their own creatures: not targeted), then `gainControl` of the chosen permanents with no duration.
// Pins: CR 101.4 and 608.2d (each opponent in turn order chooses, the choice is made as the spell resolves), CR 613.1b and 611.2a (a layer 2 effect that lasts indefinitely),
// CR 115.1 (nothing is targeted, so hexproof does not matter). Cards: SYNTHETIC, defined here, and real fixtures.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const TAKEN = 'taken';

const RICHES_SHAPE: Effect = {
  kind: 'sequence',
  effects: [
    {
      kind: 'chooseObjects',
      id: TAKEN,
      filter: { zone: 'battlefield', types: ['creature'] },
      count: 1,
      exactly: true,
      perOpponent: true,
      byChoosingPlayer: true,
    },
    { kind: 'gainControl', objects: { kind: 'chosen', id: TAKEN }, duration: 'permanent' },
  ],
};

const SPELL = 'SYNTHETIC Riches Spell';
const spell: CardDefinition = singleFace({
  name: SPELL,
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Each opponent chooses a creature they control. You gain control of those creatures.',
  abilities: [],
  spell: { effect: RICHES_SHAPE },
});

// SYNTHETIC: a 2/2 creature with hexproof.
const WARDED = 'SYNTHETIC Hexproof Bear';
const warded: CardDefinition = singleFace({
  name: WARDED,
  manaCost: ['1', 'G'],
  types: ['creature'],
  subtypes: ['Bear'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 2,
  toughness: 2,
  oracleText: 'Hexproof',
  abilities: [{ kind: 'keyword', keyword: { kind: 'hexproof' } }],
});

const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const FILLER = ['Plains', 'Plains', 'Plains'] as const;

const table = (seats: 3 | 4) => {
  const b = scenario({ seats })
    .define(spell)
    .define(warded)
    .seat(0)
    .library(...FILLER)
    .hand(SPELL)
    .battlefield('Island', { label: 'mine' })
    .seat(1)
    .library(...FILLER)
    .battlefield(WARDED)
    .battlefield(BEARS)
    .seat(2)
    .library(...FILLER)
    .battlefield(SPIDER);
  if (seats === 4) b.seat(3).library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('each opponent chooses a creature they control; you gain control of those creatures', () => {
  test('the card is valid', () => {
    expect(validateCard(spell)).toEqual([]);
  });

  test('each opponent with a creature chooses one of their own, in turn order; the controller takes them all, for good', () => {
    const g = table(4);
    g.act(0).cast(SPELL, { pay: true });
    g.passAll();
    // Seat 1 first (turn order from the controller); seat 1 cannot choose another player's creature.
    g.expect.pending('choosePermanent', 1);
    expect(() => g.act(1).choosePermanents({ name: SPIDER, seat: 2 })).toThrow();
    // A creature with hexproof can be chosen: nothing is targeted.
    g.act(1).choosePermanents({ name: WARDED, seat: 1 });
    g.expect.pending('choosePermanent', 2);
    g.act(2).choosePermanents({ name: SPIDER, seat: 2 });
    // Seat 3 controls no creature: nothing is asked of it.
    g.expect.zone(WARDED, 'battlefield', { seat: 0 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    // The effect has no duration (CR 611.2a): it lasts past the end of the turn.
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.zone(WARDED, 'battlefield', { seat: 0 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
  });
});
