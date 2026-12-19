// Beam me up (Final Frontier): "Beam me up {1}{G} (You may cast this card from your graveyard for {1}{G} if you also return a creature you control to its owner's hand. Then exile
// this spell.)": the `flashback` keyword with `beamMeUp` and a `returnToHand` of a creature in its cost.
// Pins: CR 702.196 (the rule's text is not in the repository; read from the reminder text and the rulings of 2026-10-07: cast from the graveyard by paying the cost and returning a creature
// you control to its owner's hand rather than paying the mana cost, and exiled whenever it would leave the stack), CR 118.9 (an alternative cost), CR 601.2h and 118.3 (a cost is paid
// in full, so with no creature to return the card can't be cast this way), CR 307.1 (a sorcery's timing still applies), CR 108.3 (the creature goes to its owner's hand).
// Cards: the SYNTHETIC "Frontier Survey" of this file, Grizzly Bears, Llanowar Elves and the basic lands.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SURVEY = 'SYNTHETIC Frontier Survey';
const LIBRARY = Array.from({ length: 10 }, () => 'Forest');

const survey = singleFaceCard({
  name: SURVEY,
  manaCost: ['2', 'G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText:
    "You gain 3 life.\nBeam me up {1}{G} (You may cast this card from your graveyard for {1}{G} if you also return a creature you control to its owner's hand. Then exile this spell.)",
  abilities: [
    {
      kind: 'keyword',
      keyword: {
        kind: 'flashback',
        beamMeUp: true,
        cost: [
          { kind: 'mana', symbols: ['1', 'G'] },
          { kind: 'returnToHand', what: { types: ['creature'] } },
        ],
      },
    },
  ],
  spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 } },
});

function board(creatures: readonly string[]) {
  return scenario({ seats: 3 })
    .define(survey)
    .seat(0)
    .library(...LIBRARY)
    .graveyard(SURVEY)
    .battlefield('Forest', 'Forest', ...creatures)
    .seat(1)
    .library(...LIBRARY)
    .battlefield('Grizzly Bears')
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();
}

test('the card is valid; a beam me up with no return is not', () => {
  expect(validateCard(survey), JSON.stringify(validateCard(survey))).toEqual([]);
  const face = survey.faces[0];
  if (face === undefined) throw new Error('no face');
  const without = {
    ...survey,
    faces: [
      {
        ...face,
        abilities: [
          {
            kind: 'keyword',
            keyword: {
              kind: 'flashback',
              beamMeUp: true,
              cost: [{ kind: 'mana', symbols: ['1'] }],
            },
          },
        ],
      },
    ],
  };
  expect(validateCard(without as never).length).toBeGreaterThan(0);
});

describe('"Beam me up {1}{G}"', () => {
  test('cast from the graveyard for {1}{G}, its one creature returns to its hand, and the spell is exiled', () => {
    const g = board(['Grizzly Bears']);
    g.act(0).cast(SURVEY, { alternative: 'flashback', pay: true });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.passAll();
    g.expect.life(0, 43);
    g.expect.zone(SURVEY, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('with two creatures, its caster chooses which one returns', () => {
    const g = board(['Grizzly Bears', 'Llanowar Elves']);
    g.act(0).cast(SURVEY, { alternative: 'flashback', pay: true });
    g.act(0).choosePermanents('Llanowar Elves');
    g.expect.zone('Llanowar Elves', 'hand', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.passAll();
    g.expect.zone(SURVEY, 'exile', { seat: 0 });
  });

  test('with no creature of its own (an opponent has one), it cannot be cast this way', () => {
    const g = board([]);
    g.expect.illegal(0, { cast: SURVEY, alternative: 'flashback' });
  });

  test("a sorcery: not on an opponent's turn (CR 307.1)", () => {
    const g = scenario({ seats: 3 })
      .define(survey)
      .seat(0)
      .library(...LIBRARY)
      .graveyard(SURVEY)
      .battlefield('Forest', 'Forest', 'Grizzly Bears')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).pass();
    g.act(2).pass();
    g.expect.illegal(0, { cast: SURVEY, alternative: 'flashback' });
  });
});
