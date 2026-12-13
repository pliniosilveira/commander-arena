// "Creatures you control are artifacts in addition to their other types. The same is true for creature spells you control and creature cards you own that aren't on the battlefield."
// (Biotransference): a `setTypes` static for the battlefield, `giveTypesToPermanentSpells` limited to creature spells (`onlyTypes`) and `giveTypesToCardsOffBattlefield`.
// Pins: CR 613.1d (layer 4: type-changing effects), CR 205.1b (in addition to), CR 604.3 (a static ability works in other zones only when it gives something to objects there),
// CR 109.5 (you). The enchantment is a SYNTHETIC probe built here; the creatures are real fixtures.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';

const PROBE = singleFace({
  name: 'SYNTHETIC Everywhere Probe',
  manaCost: ['4', 'G'],
  types: ['enchantment'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText:
    'SYNTHETIC: creatures you control, creature spells you control and creature cards you own are artifacts too.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'setTypes',
        subject: {
          kind: 'filter',
          filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
        },
        types: ['artifact'],
        additive: true,
      },
    },
    {
      kind: 'static',
      static: { kind: 'giveTypesToPermanentSpells', types: ['artifact'], onlyTypes: ['creature'] },
    },
    {
      kind: 'static',
      static: {
        kind: 'giveTypesToCardsOffBattlefield',
        what: { types: ['creature'], controller: 'you' },
        types: ['artifact'],
      },
    },
  ] as Ability[],
});

const BEARS = 'Grizzly Bears';
const FILLER = ['Plains', 'Plains', 'Plains'] as const;

const game = (
  seats: 2 | 3,
  configure: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
) => {
  let b = configure(
    scenario({ seats })
      .define(PROBE)
      .seat(0)
      .library(...FILLER),
  );
  for (let s = 1; s < seats; s += 1)
    b = b
      .seat(s as 1 | 2)
      .library(...FILLER)
      .battlefield(BEARS);
  return b.at('precombatMain', { active: 0 }).build();
};

const typesOf = (g: ScenarioGame, name: string, zone: string, seat = 0): readonly string[] =>
  derive(g.state, g.object({ name, zone, seat } as never)).types;

test('the probe card is valid', () => {
  expect(validateCard(PROBE)).toEqual([]);
});

describe('creatures become artifacts in every zone (CR 613.1d)', () => {
  test.each([2, 3] as const)(
    'on the battlefield, in hand and in the graveyard (%i seats)',
    (seats) => {
      const g = game(seats, (b) =>
        b.battlefield(PROBE.name, BEARS, 'Forest').hand(BEARS).graveyard(BEARS),
      );
      expect(typesOf(g, BEARS, 'battlefield')).toEqual(['creature', 'artifact']);
      expect(typesOf(g, BEARS, 'hand')).toEqual(['creature', 'artifact']);
      expect(typesOf(g, BEARS, 'graveyard')).toEqual(['creature', 'artifact']);
      // A land is not a creature, and the opponents' creatures are theirs.
      expect(typesOf(g, 'Forest', 'battlefield')).toEqual(['land']);
      for (let s = 1; s < seats; s += 1)
        expect(typesOf(g, BEARS, 'battlefield', s)).toEqual(['creature']);
      g.expect.invariants();
    },
  );

  test('a creature spell on the stack is an artifact spell', () => {
    const g = game(3, (b) => b.battlefield(PROBE.name, 'Forest', 'Forest').hand(BEARS));
    g.act(0).cast(BEARS, { pay: true });
    expect(typesOf(g, BEARS, 'stack')).toEqual(['creature', 'artifact']);
  });

  test('a noncreature permanent spell is not given the type (onlyTypes)', () => {
    const g = game(2, (b) =>
      b.battlefield(PROBE.name, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest').hand(PROBE.name),
    );
    g.act(0).cast(PROBE.name, { pay: true });
    expect(typesOf(g, PROBE.name, 'stack')).toEqual(['enchantment']);
  });

  test('without the enchantment nothing is given', () => {
    const g = game(2, (b) => b.battlefield(BEARS).hand(BEARS).graveyard(BEARS));
    expect(typesOf(g, BEARS, 'battlefield')).toEqual(['creature']);
    expect(typesOf(g, BEARS, 'hand')).toEqual(['creature']);
  });

  test('a creature card of an opponent in its own hand is not given the type', () => {
    const g = game(3, (b) => b.battlefield(PROBE.name).seat(1).hand(BEARS));
    expect(typesOf(g, BEARS, 'hand', 1)).toEqual(['creature']);
  });
});
