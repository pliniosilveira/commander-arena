// Kaima, the Fractured Calm: "At the beginning of your end step, goad each creature your opponents control that's enchanted by an Aura you control. Put a +1/+1 counter on ~ for each
// creature goaded this way." Pins: CR 701.15a (goad), CR 701.15d (a creature already goaded by the same player is not goaded again, so it is not counted), CR 303.4e (an Aura's
// controller is separate from the enchanted creature's), CR 608.2c (what the instructions before it did), 3 seats (every opponent's creatures). Cards: the SYNTHETIC cards of this file and Grizzly Bears.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { goadersOf } from '../src/rules/goad';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const KAIMA = 'SYNTHETIC Fractured Calm';
const AURA = 'SYNTHETIC Plain Aura';
const BEARS = 'Grizzly Bears';

function kaimaCard(name: string, goads: number) {
  const goad = {
    kind: 'goad',
    objects: {
      kind: 'each',
      filter: { types: ['creature'], controller: 'opponent', enchantedByYou: true },
    },
  } as const;
  return singleFaceCard({
    name,
    manaCost: ['1', 'W'],
    types: ['creature'],
    subtypes: ['Spirit'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 1,
    toughness: 1,
    oracleText:
      'SYNTHETIC: goad each creature your opponents control that is enchanted by an Aura you control. Put a +1/+1 counter on this for each creature goaded this way.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'endStep', whose: 'you' },
        effect: {
          kind: 'sequence',
          effects: [
            ...Array.from({ length: goads }, () => goad),
            {
              kind: 'addCounters',
              objects: { kind: 'this' },
              counter: '+1/+1',
              count: { kind: 'thisWay', what: 'goadedCount' },
            },
          ],
        },
      },
    ],
  });
}

const kaima = kaimaCard(KAIMA, 1);
const twiceKaima = kaimaCard('SYNTHETIC Twice Calm', 2);

const aura = singleFaceCard({
  name: AURA,
  manaCost: ['1', 'W'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'Enchant creature',
  abilities: [{ kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } }],
});

/** Seat 0 has Kaima; seats 1 and 2 each have a Bears. `mine` lists which Bears (by seat) seat 0's Aura is on; `theirs` the same for the Aura of the Bears' own controller. */
function board(
  mine: readonly (1 | 2)[],
  theirs: readonly (1 | 2)[] = [],
  card: typeof kaima = kaima,
) {
  let b = scenario({ seats: 3 }).define(card).define(aura).seat(0).battlefield(card.name);
  b = b
    .seat(1)
    .battlefield(BEARS, { label: 'bears1' })
    .seat(2)
    .battlefield(BEARS, { label: 'bears2' });
  for (const s of mine) b = b.seat(0).battlefield(AURA, { attachedTo: `bears${s}` });
  for (const s of theirs) b = b.seat(s).battlefield(AURA, { attachedTo: `bears${s}` });
  const g = b.at('postcombatMain', { active: 0 }).build();
  g.advanceTo('end');
  return g;
}

describe('the card is valid', () => {
  test('validateCard finds nothing', () => {
    expect(validateCard(kaima)).toEqual([]);
  });
});

describe('goad each creature your opponents control that is enchanted by an Aura you control', () => {
  test('both opponents have a creature enchanted by my Aura: both goaded, two counters', () => {
    const g = board([1, 2]);
    g.passAll();
    g.expect.counters(KAIMA, { '+1/+1': 2 });
    for (const s of [1, 2] as const) {
      const [bears] = g.find({ name: BEARS, seat: s });
      if (bears === undefined) throw new Error('no bears');
      expect(goadersOf(g.state, bears.id)).toEqual([0]);
    }
    g.expect.invariants();
  });

  test('only a creature enchanted by an Aura I control is goaded and counted (CR 303.4e)', () => {
    const g = board([1], [2]);
    g.passAll();
    g.expect.counters(KAIMA, { '+1/+1': 1 });
  });

  test('a creature already goaded by the same player is not goaded again, so it is not counted twice (CR 701.15d)', () => {
    const g = board([1, 2], [], twiceKaima);
    g.passAll();
    g.expect.counters(twiceKaima.name, { '+1/+1': 2 });
  });

  test('no creature qualifies: nothing is goaded and no counter is put', () => {
    const g = board([]);
    g.passAll();
    g.expect.counters(KAIMA, {});
  });
});
