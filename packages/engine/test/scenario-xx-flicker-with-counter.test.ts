// "{1}{G}{U}: Exile another target creature you control, then return it to the battlefield under its owner's control with a +1/+1 counter on it. Activate only as a sorcery."
// (Lilysplash Mentor, issue 1125): an `exile` and a `moveToZone` of the object the exile moved (`moved`, CR 400.7j) with `withCounters` (CR 122.6: it enters with the counter).
// Pins the card's rulings: the creature comes back and has only that counter, so counters it had are gone and it has only the new one (CR 400.7). Cards are SYNTHETIC but for the real
// Grizzly Bears and basic lands.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const MENTOR = 'SYNTHETIC Splash Mentor';
const BEARS = 'Grizzly Bears';

const mentor: CardDefinition = singleFace({
  name: MENTOR,
  manaCost: ['2', 'G', 'U'],
  types: ['creature'],
  colors: ['G', 'U'],
  colorIdentity: ['G', 'U'],
  power: 4,
  toughness: 4,
  oracleText:
    "SYNTHETIC: {1}{G}{U}: Exile another target creature you control, then return it to the battlefield under its owner's control with a +1/+1 counter on it.",
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['1', 'G', 'U'] }],
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'you', other: true },
          },
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'exile', objects: { kind: 'target', id: 't1' } },
          {
            kind: 'moveToZone',
            objects: { kind: 'moved' },
            to: 'battlefield',
            withCounters: { counter: '+1/+1', count: 1 },
            controller: 'owner',
          },
        ],
      },
      timing: 'sorcery',
    },
  ],
});

const build = () =>
  scenario()
    .define(mentor)
    .seat(0)
    .battlefield(MENTOR, BEARS, 'Forest', 'Island', 'Island')
    .at('precombatMain', { active: 0 })
    .build();

describe('flicker with a +1/+1 counter', () => {
  test('the SYNTHETIC card passes validateCard', () => {
    expect(validateCard(mentor)).toEqual([]);
  });

  test('the creature comes back with one +1/+1 counter, and has only that counter', () => {
    const g = build();
    g.act(0).activate(MENTOR, { targets: [{ name: BEARS }], pay: true });
    g.pass().pass();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.pt(BEARS, 3, 3);
  });
});
