// Gran-Gran: "Noncreature spells you cast cost {1} less to cast as long as there are three or more Lesson cards in your graveyard."
// Pins: CR 601.2f (the total cost is determined with the reductions), CR 118.7a (a reduction takes only generic mana), CR 604.2 and 611.3a (a static ability of a permanent that applies
// only while its condition holds, read as the cost is determined), CR 404.1 (only the cards in the graveyard of the permanent's controller), "you cast" (an opponent's spell is not
// reduced, with 3 seats too) and creature spells, which the filter leaves out.
// Cards: the SYNTHETIC "Prodigy" and SYNTHETIC Lesson of this file, SYNTHETIC Blue Bears ({1}{U}), SYNTHETIC Sorcery ({1}{U}) and the basic lands.
import { describe, expect, test } from 'vitest';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const PRODIGY = 'SYNTHETIC Lesson Prodigy';
const LESSON = 'SYNTHETIC Lesson Study';
const SORCERY = 'SYNTHETIC Plain Sorcery';
const BEARS = 'SYNTHETIC Blue Bears';

const prodigy = singleFaceCard({
  name: PRODIGY,
  manaCost: ['U'],
  types: ['creature'],
  subtypes: ['Human', 'Peasant'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 1,
  toughness: 2,
  oracleText:
    'Noncreature spells you cast cost {1} less to cast as long as there are three or more Lesson cards in your graveyard.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'costReduction',
        spells: { controller: 'you', notTypes: ['creature'] },
        amount: 1,
      },
      condition: {
        kind: 'amountIs',
        amount: {
          kind: 'countOf',
          filter: { zone: 'graveyard', controller: 'you', subtypes: ['Lesson'] },
        },
        compare: { cmp: 'atLeast', value: 3 },
      },
    },
  ],
});

const bears = singleFaceCard({
  name: BEARS,
  manaCost: ['1', 'U'],
  types: ['creature'],
  subtypes: ['Bear'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 2,
  toughness: 2,
  oracleText: '',
  abilities: [],
});

const lesson = singleFaceCard({
  name: LESSON,
  manaCost: ['U'],
  types: ['sorcery'],
  subtypes: ['Lesson'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'SYNTHETIC: does nothing.',
  abilities: [],
  spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
});

const sorcery = singleFaceCard({
  name: SORCERY,
  manaCost: ['1', 'U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'SYNTHETIC: does nothing.',
  abilities: [],
  spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
});

/** Seat 0 has the Prodigy, `lessons` Lesson cards in the graveyard, one Island and the sorcery and the Bears in hand. Seat 1 (and seat 2) hold their own Lessons. */
function board(lessons: number, seats = 2): ScenarioGame {
  let b = scenario({ seats })
    .seat(0)
    .define(prodigy)
    .define(lesson)
    .define(sorcery)
    .define(bears)
    .hand(SORCERY, BEARS)
    .battlefield('Island', PRODIGY)
    .library('Island', 'Island', 'Island');
  for (let i = 0; i < lessons; i++) b = b.graveyard(LESSON);
  b = b.seat(1).library('Island', 'Island', 'Island');
  if (seats > 2) b = b.seat(2).library('Island', 'Island', 'Island');
  return b.at('precombatMain').build();
}

describe('"Noncreature spells you cast cost {1} less to cast as long as there are three or more Lesson cards in your graveyard."', () => {
  test('with three Lessons the {1}{U} sorcery costs {U}: the one Island pays it', () => {
    const g = board(3);
    g.act(0).cast(SORCERY, { pay: true });
    g.passAll();
    g.expect.zone(SORCERY, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('with two Lessons the condition does not hold: the sorcery costs {1}{U} and one Island cannot pay it', () => {
    const g = board(2);
    expect(() => g.act(0).cast(SORCERY, { pay: true })).toThrow(/cannot pay|engine rejected/);
  });

  test('a creature spell is not reduced even with three Lessons', () => {
    const g = board(3);
    expect(() => g.act(0).cast(BEARS, { pay: true })).toThrow(/cannot pay|engine rejected/);
  });

  test('the Lessons of another graveyard do not count, with three seats too', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(prodigy)
      .define(lesson)
      .define(sorcery)
      .hand(SORCERY)
      .battlefield('Island', PRODIGY)
      .library('Island', 'Island', 'Island')
      .graveyard(LESSON, LESSON)
      .seat(1)
      .library('Island', 'Island', 'Island')
      .graveyard(LESSON, LESSON)
      .seat(2)
      .library('Island', 'Island', 'Island')
      .graveyard(LESSON)
      .at('precombatMain')
      .build();
    expect(() => g.act(0).cast(SORCERY, { pay: true })).toThrow(/cannot pay|engine rejected/);
  });

  test("an opponent's spell is not reduced by it, with three seats", () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(prodigy)
      .define(lesson)
      .define(sorcery)
      .battlefield(PRODIGY)
      .library('Island', 'Island', 'Island')
      .graveyard(LESSON, LESSON, LESSON)
      .seat(1)
      .hand(SORCERY)
      .battlefield('Island')
      .library('Island', 'Island', 'Island')
      .seat(2)
      .library('Island', 'Island', 'Island')
      .at('precombatMain', { active: 1 })
      .build();
    expect(() => g.act(1).cast(SORCERY, { pay: true })).toThrow(/cannot pay|engine rejected/);
  });
});
