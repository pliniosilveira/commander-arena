// "+2: Up to one target creature an opponent controls attacks ~ during its controller's next turn if able." (Gideon, Battle-Forged; CR 508.1d, 611.2a, 611.2c, 500.1, 606; rule numbers
// unchecked, the CR text was not available): a requirement on the creature chosen, not on its controller's other creatures: during the next turn of its controller (the turn it resolves
// in not counted) it attacks the planeswalker if able; a creature that cannot attack, or a planeswalker that has left, makes it moot. The card is the SYNTHETIC "Lure Walker".
import { describe, expect, test } from 'vitest';
import { loyaltyAbility } from '../src/cards/fixtures/synthetic-planeswalkers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const WALKER = 'SYNTHETIC Lure Walker';
const BEARS = 'Grizzly Bears';
const HAWK = "Healer's Hawk";
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const walker = singleFaceCard({
  name: WALKER,
  manaCost: ['2', 'W'],
  supertypes: ['legendary'],
  types: ['planeswalker'],
  subtypes: ['Zed'],
  colors: ['W'],
  colorIdentity: ['W'],
  loyalty: 4,
  oracleText:
    "+2: Up to one target creature an opponent controls attacks ~ during its controller's next turn if able.",
  abilities: [
    loyaltyAbility(
      2,
      {
        kind: 'requireObjectsAttackSource',
        objects: { kind: 'target', id: 't1' },
        duration: 'untilEndOfTheirNextTurn',
      },
      [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
          },
          min: 0,
          max: 1,
        },
      ],
    ),
  ],
});

const board = () =>
  scenario({ seats: 3 })
    .seat(0)
    .define(walker)
    .library(...LIBRARY)
    .battlefield(WALKER, 'Plains')
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS, HAWK, 'Plains')
    .seat(2)
    .library(...LIBRARY)
    .battlefield('Plains')
    .at('precombatMain', { active: 0 })
    .build();

const plus2 = (g: ReturnType<typeof board>, target: string | null = BEARS) => {
  g.act(0).activate(WALKER, { ability: 0, targets: target === null ? [] : [target] });
  g.passAll();
};

const toOpponentsAttack = (g: ReturnType<typeof board>) => {
  g.advanceTo('precombatMain', { turn: 'next' });
  g.advanceTo('declareAttackers', { attack: false });
  const d = g.state.pending;
  if (d?.kind !== 'declareAttackers') throw new Error(`expected declareAttackers, got ${d?.kind}`);
  return d;
};

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(walker)).toEqual([]);
  });

  test('the duration is the end of the next turn of the controller of the creature', () => {
    const bad = JSON.parse(JSON.stringify(walker));
    bad.faces[0].abilities[0].effect.duration = 'untilEndOfTurn';
    expect(
      validateCard(bad)
        .map((i) => i.message)
        .join('\n'),
    ).toMatch(/next turn/);
  });
});

describe('"+2: Up to one target creature an opponent controls attacks ~ during its controller\'s next turn if able"', () => {
  test('only the creature chosen is required to attack the planeswalker, the other is free', () => {
    const g = board();
    plus2(g);
    const d = toOpponentsAttack(g);
    expect(d.mustAttack).toEqual([g.id(BEARS)]);
    // Not attacking with it, or attacking the player with it, is refused; the walker is accepted (CR 508.1d).
    expect(g.act(1).try.declareAttackers([]).ok).toBe(false);
    expect(g.act(1).try.declareAttackers([{ attacker: BEARS, target: { player: 0 } }]).ok).toBe(
      false,
    );
    expect(g.act(1).try.declareAttackers([{ attacker: BEARS, target: WALKER }]).ok).toBe(true);
  });

  test('the other creature may attack the player, or stay home', () => {
    const g = board();
    plus2(g);
    toOpponentsAttack(g);
    expect(
      g.act(1).try.declareAttackers([
        { attacker: BEARS, target: WALKER },
        { attacker: HAWK, target: { player: 0 } },
      ]).ok,
    ).toBe(true);
  });

  test('with no target the ability does nothing', () => {
    const g = board();
    plus2(g, null);
    const d = toOpponentsAttack(g);
    expect(d.mustAttack).toEqual([]);
  });
});
