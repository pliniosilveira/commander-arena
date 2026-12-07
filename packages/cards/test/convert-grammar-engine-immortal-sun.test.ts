// "Players can't activate planeswalkers' loyalty abilities." (The Immortal Sun; the REAL Oracle text of the card goes through the grammar with no override) and its three other
// lines played together: "At the beginning of your draw step, draw an additional card.", "Spells you cast cost {1} less to cast.", "Creatures you control get +1/+1."
// Pins (numbers the code and docs already cite; the CR text was not read here): CR 606.1 and 606.2 (a loyalty ability), 606.3 (sorcery timing, once a turn), 101.2 ("can't" beats
// "can"), 604.1 (a static ability), 504.1 (the draw step), 601.2f (a cost reduction), 613.4c (+1/+1), 102.2 (opponents). Fixtures derived from SYNTHETIC cards say SYNTHETIC.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const sun = real('The Immortal Sun');
const SUN = sun.name;
const WALKER = 'SYNTHETIC Loyalty Walker'; // +1: gain 2 life; 0: draw a card; -2: 3 damage to a creature
const FILLER = Array.from({ length: 12 }, () => 'Plains');

function fixtureDefinition(name: string): CardDefinition {
  const def = scenario()
    .seat(0)
    .battlefield(name)
    .build()
    .state.definitions.find((d) => d.name === name);
  if (def === undefined) throw new Error(`${name} is missing`);
  return def;
}

/** SYNTHETIC: a planeswalker that also has "{T}: You gain 1 life." (an activated ability that is not a loyalty ability). */
const TAP_WALKER: CardDefinition = (() => {
  const def = fixtureDefinition('SYNTHETIC Static Walker');
  const face = def.faces[0];
  if (face === undefined) throw new Error('fixture has no face');
  const name = 'SYNTHETIC Tap Walker';
  return {
    ...def,
    name,
    faces: [
      {
        ...face,
        name,
        abilities: [
          ...face.abilities,
          {
            kind: 'activated',
            cost: [{ kind: 'tap' }],
            effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
          },
        ],
      },
    ],
  };
})();
const TAP_ABILITY = 3; // after the static, the triggered and the loyalty ability of the base card

/** SYNTHETIC: a walker that is an artifact, not a planeswalker, by its own static ability (CR 205.1a, 613.1d): its loyalty abilities are no planeswalker's. */
const LOYAL_ARTIFACT: CardDefinition = (() => {
  const def = fixtureDefinition(WALKER);
  const face = def.faces[0];
  if (face === undefined) throw new Error('fixture has no face');
  const name = 'SYNTHETIC Loyal Artifact';
  return {
    ...def,
    name,
    faces: [
      {
        ...face,
        name,
        abilities: [
          {
            kind: 'static',
            static: { kind: 'loseTypes', subject: { kind: 'this' }, types: ['planeswalker'] },
          },
          ...face.abilities,
        ],
      },
    ],
  };
})();

describe('The Immortal Sun reads as a supported card', () => {
  test('the card is valid and carries the lock as a static ability', () => {
    expect(validateCard(sun)).toEqual([]);
    expect(sun.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: { kind: 'cantActivateLoyaltyAbilities' },
    });
  });
});

describe('"Players can\'t activate planeswalkers\' loyalty abilities" (CR 606.1, 101.2)', () => {
  test('without it the walker works; with it, its controller cannot activate any loyalty ability', () => {
    const free = scenario().seat(0).battlefield(WALKER).build();
    expect(free.act(0).try.activate(WALKER, { ability: 0 }).ok).toBe(true);

    const g = scenario().define(sun).seat(0).battlefield(WALKER, SUN).build();
    for (const ability of [0, 1, 2]) {
      g.expect.illegal(0, { activate: WALKER, ability });
    }
  });

  test('with three seats it stops every player on their own turn, whoever controls the Sun', () => {
    for (const active of [0, 1, 2] as const) {
      // The Sun belongs to the next seat, so it is always an opponent's.
      const sunSeat = (active + 1) % 3;
      const g = scenario({ seats: 3 })
        .define(sun)
        .seat(sunSeat)
        .battlefield(SUN)
        .seat(active)
        .battlefield(WALKER)
        .at('precombatMain', { active })
        .build();
      g.expect.illegal(active, { activate: WALKER, ability: 0 });
    }
  });

  test('"can\'t" beats "can": more activations a turn do not get around it', () => {
    const g = scenario()
      .define(sun)
      .seat(0)
      .battlefield(WALKER, SUN, 'SYNTHETIC Twice Oath')
      .build();
    g.expect.illegal(0, { activate: WALKER, ability: 0 });
  });

  test('it ends when the Sun is not on the battlefield', () => {
    const g = scenario().define(sun).seat(0).battlefield(WALKER).seat(1).battlefield(SUN).build();
    g.expect.illegal(0, { activate: WALKER, ability: 0 });
    const gone = scenario().define(sun).seat(0).battlefield(WALKER).seat(1).graveyard(SUN).build();
    expect(gone.act(0).try.activate(WALKER, { ability: 0 }).ok).toBe(true);
  });

  test('other activated abilities of a planeswalker still work', () => {
    const g = scenario()
      .define(sun)
      .define(TAP_WALKER)
      .seat(0)
      .battlefield(SUN, TAP_WALKER.name)
      .build();
    g.expect.illegal(0, { activate: TAP_WALKER.name, ability: 2 });
    expect(g.act(0).try.activate(TAP_WALKER.name, { ability: TAP_ABILITY }).ok).toBe(true);
  });

  test('a permanent that is not a planeswalker keeps an ability with a loyalty symbol in its cost', () => {
    const g = scenario()
      .define(sun)
      .define(LOYAL_ARTIFACT)
      .seat(0)
      .battlefield(SUN, LOYAL_ARTIFACT.name)
      .build();
    g.expect.derived(LOYAL_ARTIFACT.name, { types: [] });
    // Index 0 is the static ability; the first loyalty ability is index 1.
    expect(g.act(0).try.activate(LOYAL_ARTIFACT.name, { ability: 1 }).ok).toBe(true);
  });
});

describe('The Immortal Sun: its other three lines together', () => {
  test('the draw step gives the controller one more card, and only on their own turn', () => {
    for (const active of [0, 1] as const) {
      const g = scenario()
        .define(sun)
        .seat(0)
        .library(...FILLER)
        .battlefield(SUN)
        .seat(1)
        .library(...FILLER)
        .at('upkeep', { active })
        .build();
      g.advanceTo('draw');
      g.passAll();
      g.expect.handSize(active, active === 0 ? 2 : 1);
      g.expect.handSize(active === 0 ? 1 : 0, 0);
    }
  });

  test('spells the controller casts cost {1} less, the opponent pays full price', () => {
    const mine = scenario()
      .define(sun)
      .seat(0)
      .hand('Grizzly Bears')
      .battlefield(SUN, 'Forest')
      .seat(1)
      .library('Forest')
      .build();
    expect(mine.act(0).try.cast('Grizzly Bears').ok).toBe(true);

    const theirs = scenario()
      .define(sun)
      .seat(0)
      .battlefield(SUN)
      .seat(1)
      .hand('Grizzly Bears')
      .battlefield('Forest')
      .at('precombatMain', { active: 1 })
      .build();
    theirs.expect.illegal(1, { cast: 'Grizzly Bears' });
  });

  test('creatures the controller has get +1/+1, the opponent creatures do not', () => {
    const g = scenario()
      .define(sun)
      .seat(0)
      .battlefield(SUN, 'Grizzly Bears')
      .seat(1)
      .battlefield('Giant Spider')
      .build();
    g.expect.pt('Grizzly Bears', 3, 3);
    g.expect.pt('Giant Spider', 2, 4);
  });

  test('all four lines at once: cast a creature for less, it is bigger, the walker is locked', () => {
    const g = scenario()
      .define(sun)
      .seat(0)
      .library(...FILLER)
      .hand('Grizzly Bears')
      .battlefield(SUN, 'Forest', WALKER)
      .seat(1)
      .library(...FILLER)
      .build();
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.expect.pt('Grizzly Bears', 3, 3);
    g.expect.illegal(0, { activate: WALKER, ability: 1 });
    g.expect.invariants();
  });
});
