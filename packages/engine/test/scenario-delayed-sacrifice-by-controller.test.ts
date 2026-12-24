// "Its controller sacrifices it at the beginning of the next end step" (a `delayedTrigger` of a `sacrifice` of `moved` with `byController`; SYNTHETIC cards written as AST). Pins:
// CR 603.7c (the delayed ability is about the permanent that was put), CR 701.21a (without `byController` only a permanent the controller of the ability controls is sacrificed;
// with it, whoever controls it then does), and the validation of the delayed shape.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, type Effect, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 8 }, () => 'Mountain');

const spell = (name: string, effect: Effect): CardDefinition =>
  singleFace({
    name,
    manaCost: ['B'],
    types: ['instant'],
    oracleText: 'SYNTHETIC',
    colors: ['B'],
    colorIdentity: ['B'],
    spell: { effect },
  });

const put = (theirs: boolean): Effect => ({
  kind: 'sequence',
  effects: [
    {
      kind: 'moveToZone',
      objects: {
        kind: 'choose',
        filter: { zone: 'hand', types: ['creature'], controller: 'you' },
        optional: true,
      },
      to: 'battlefield',
    },
    {
      kind: 'delayedTrigger',
      at: { step: 'endStep', whose: 'each' },
      effect: {
        kind: 'sacrifice',
        objects: { kind: 'moved' },
        ...(theirs ? { byController: true } : {}),
      },
    },
  ],
});

const THEIRS = spell('SYNTHETIC Borrowed Dance', put(true));
const MINE = spell('SYNTHETIC Own Dance', put(false));
const STEAL = singleFace({
  name: 'SYNTHETIC Steal',
  manaCost: ['B'],
  types: ['instant'],
  oracleText: 'SYNTHETIC',
  colors: ['B'],
  colorIdentity: ['B'],
  spell: {
    targets: [{ id: 't1', what: { kind: 'object', filter: { types: ['creature'] } } }],
    effect: { kind: 'gainControl', objects: { kind: 'target', id: 't1' }, duration: 'permanent' },
  },
});

test('the cards are valid', () => {
  for (const card of [THEIRS, MINE, STEAL]) expect(validateCard(card)).toEqual([]);
});

describe.each([2, 3] as const)('a stolen creature with %i seats', (seats) => {
  const thief = (seats - 1) as 1 | 2;
  const run = (card: CardDefinition) => {
    let b = scenario({ seats })
      .define(card)
      .define(STEAL)
      .seat(0)
      .library(...LIBRARY)
      .hand(card.name, BEARS)
      .battlefield('Swamp');
    for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2).library(...LIBRARY);
    const g = b
      .seat(thief)
      .hand(STEAL.name)
      .battlefield('Swamp')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(card.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(BEARS);
    for (let s = 0; s < thief; s += 1) g.act(s as 0 | 1).pass();
    g.act(thief).cast(STEAL.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    return g;
  };

  test('its controller sacrifices it', () => {
    run(THEIRS).expect.zone(BEARS, 'graveyard', { seat: 0 });
  });

  test('a plain sacrifice does nothing to a permanent another player controls', () => {
    run(MINE).expect.zone(BEARS, 'battlefield', { seat: thief });
  });
});
