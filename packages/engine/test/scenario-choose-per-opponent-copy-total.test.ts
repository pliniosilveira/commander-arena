// "When you cast this spell, for each opponent, choose a creature that player controls. Create a token that's a copy of one of those creatures, except its power is equal to the total
// power of those creatures, its toughness is equal to the total toughness of those creatures, and it's a colorless Eldrazi creature." (Benthic Anomaly shape, issue 115):
// `chooseObjects` with `perOpponent` (one creature of each opponent, chosen by the controller, not targeted), `chooseObjects` with `fromChosen` (one of those), an `aggregate` over the
// chosen objects (`chosen`), and a `copyOf` whose power and toughness are amounts read as the token is created (`ptAmounts`), colorless and an Eldrazi creature instead of its other types.
// Pins: CR 101.4 and 608.2d (the choices, in turn order, of the controller), CR 707.2 and 707.9b (the exceptions are copiable values), CR 707.9d (a characteristic-defining ability of
// what the exception sets is not copied), CR 205.1a (the types and subtypes are replaced; the supertypes stay), CR 105.2c (colorless). Cards: SYNTHETIC, defined here, and real fixtures.
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const CHOSEN = 'perOpponent';
const COPIED = 'copied';
const total = (stat: 'power' | 'toughness') =>
  ({ kind: 'aggregate', how: 'total', stat, filter: {}, chosen: CHOSEN }) as const;

const BENTHIC: Effect = {
  kind: 'sequence',
  effects: [
    {
      kind: 'chooseObjects',
      id: CHOSEN,
      filter: { zone: 'battlefield', types: ['creature'] },
      count: 1,
      exactly: true,
      perOpponent: true,
    },
    {
      kind: 'chooseObjects',
      id: COPIED,
      filter: { zone: 'battlefield' },
      count: 1,
      exactly: true,
      fromChosen: CHOSEN,
    },
    {
      kind: 'createToken',
      token: {
        kind: 'copyOf',
        object: { kind: 'chosen', id: COPIED },
        ptAmounts: { power: total('power'), toughness: total('toughness') },
        setColors: [],
        setTypes: ['creature'],
        setCreatureTypes: ['Eldrazi'],
      },
      count: 1,
    },
  ],
};

const ANOMALY = 'SYNTHETIC Deep Anomaly';
const anomaly: CardDefinition = singleFace({
  name: ANOMALY,
  manaCost: ['U'],
  types: ['creature'],
  subtypes: ['Eldrazi', 'Serpent'],
  colors: [],
  colorIdentity: ['U'],
  power: 7,
  toughness: 8,
  oracleText: 'test',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you', self: true },
      effect: BENTHIC,
    } as Ability,
  ],
});

// SYNTHETIC: a legendary green artifact creature Elf with flying, 3/1.
const RELIC = 'SYNTHETIC Legendary Relic Elf';
const relic: CardDefinition = singleFace({
  name: RELIC,
  manaCost: ['2', 'G'],
  supertypes: ['legendary'],
  types: ['artifact', 'creature'],
  subtypes: ['Elf'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 3,
  toughness: 1,
  oracleText: 'Flying',
  abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }],
});

const BEARS = 'Grizzly Bears'; // 2/2
const SPIDER = 'Giant Spider'; // 2/4
const FILLER = ['Plains', 'Plains', 'Plains'] as const;

const table = (seats: 3 | 4) => {
  const b = scenario({ seats })
    .define(anomaly)
    .define(relic)
    .seat(0)
    .library(...FILLER)
    .hand(ANOMALY)
    .battlefield('Island', BEARS)
    .seat(1)
    .library(...FILLER)
    .battlefield(RELIC, { counters: { '+1/+1': 1 } })
    .battlefield(BEARS, { label: 'other bears' })
    .seat(2)
    .library(...FILLER)
    .battlefield(SPIDER);
  if (seats === 4) b.seat(3).library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('for each opponent, choose a creature; a copy of one of them with the total power and toughness', () => {
  test('the card is valid', () => {
    expect(validateCard(anomaly)).toEqual([]);
  });

  test('one creature of each opponent who has one, chosen by the controller; the copy has the total P/T (as they are now), is colorless and an Eldrazi creature only, and keeps its supertypes and abilities', () => {
    const g = table(4);
    g.act(0).cast(ANOMALY, { pay: true });
    g.passAll();
    // Seat 1 first (turn order from the controller): the Relic Elf (a 4/2 with its counter), then seat 2's Spider; seat 3 has none, so nothing is asked of it.
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents({ name: RELIC, seat: 1 });
    g.act(0).choosePermanents({ name: SPIDER, seat: 2 });
    // One of those to copy, and only one of those.
    expect(() => g.act(0).choosePermanents('other bears')).toThrow();
    g.act(0).choosePermanents({ name: RELIC, seat: 1 });
    g.passAll();
    const token = { name: RELIC, seat: 0, zone: 'battlefield' } as const;
    g.expect.pt(token, 6, 6);
    g.expect.derived(token, {
      types: ['creature'],
      supertypes: ['legendary'],
      subtypes: ['Eldrazi'],
      colors: [],
      keywords: ['flying'],
    });
    g.expect.counters(token, {});
    g.expect.zone(RELIC, 'battlefield', { seat: 1 });
  });

  test('a creature of the controller is never offered, and with one choice the copy is of it', () => {
    const g = table(3);
    g.act(0).cast(ANOMALY, { pay: true });
    g.passAll();
    expect(() => g.act(0).choosePermanents({ name: BEARS, seat: 0 })).toThrow();
    g.act(0).choosePermanents('other bears');
    g.act(0).choosePermanents({ name: SPIDER, seat: 2 });
    g.act(0).choosePermanents({ name: SPIDER, seat: 2 });
    g.passAll();
    const token = { name: SPIDER, seat: 0, zone: 'battlefield' } as const;
    g.expect.pt(token, 4, 6);
    g.expect.derived(token, { colors: [], subtypes: ['Eldrazi'], types: ['creature'] });
  });
});
