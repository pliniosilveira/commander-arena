// Blame Game deck: what `validateCard` allows of "each player who put counters on a creature this way" (the `PlayerSelector` `putCountersThisWay`), of the `players` and `planeswalkers` of
// `creaturesCantAttackYou` (Orzhov Advokist) and of `heldByCounter` (Immortal Obligation, CR 611.2b). SYNTHETIC cards only.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Effect, validateCard } from '../src/index';

const base = {
  manaCost: ['1'],
  colors: [],
  colorIdentity: [],
  oracleText: 'Test.',
} as const;

const messages = (effect: Effect) =>
  validateCard(
    singleFace({
      ...base,
      name: 'SYNTHETIC Test Sorcery',
      types: ['sorcery'],
      spell: { effect },
    }),
  ).map((i) => i.message);

const PUT: Effect = {
  kind: 'addCounters',
  objects: { kind: 'chosen', id: 'm1' },
  counter: '+1/+1',
  count: 2,
};
const OFFER: Effect = {
  kind: 'playersMay',
  players: { kind: 'eachPlayer' },
  runsAs: 'chooser',
  effect: {
    kind: 'sequence',
    effects: [
      {
        kind: 'chooseObjects',
        id: 'm1',
        filter: { types: ['creature'], controller: 'you' },
        count: 1,
        exactly: true,
      },
      PUT,
    ],
  },
};
const BAR: Effect = {
  kind: 'creaturesCantAttackYou',
  creatures: { types: ['creature'] },
  duration: 'untilYourNextTurn',
  players: { kind: 'putCountersThisWay' },
  planeswalkers: true,
};

describe('putCountersThisWay and the group bar of creaturesCantAttackYou', () => {
  test('the players who put counters, after the offer in the same sequence', () => {
    expect(messages({ kind: 'sequence', effects: [OFFER, BAR] })).toEqual([]);
  });

  test('with no addCounters before it, it names nobody and is refused', () => {
    expect(messages(BAR).join()).toContain('needs an addCounters effect before it');
  });

  test('players does not go with player or tax', () => {
    expect(
      messages({
        kind: 'sequence',
        effects: [OFFER, { ...BAR, player: { kind: 'you' } }],
      }).join(),
    ).toContain('players does not go with player or tax');
    expect(
      messages({
        kind: 'sequence',
        effects: [
          OFFER,
          {
            kind: 'creaturesCantAttackYou',
            creatures: { types: ['creature'] },
            duration: 'untilYourNextTurn',
            players: { kind: 'putCountersThisWay' },
            tax: [{ kind: 'mana', symbols: ['2'] }],
          },
        ],
      }).join(),
    ).toContain('players does not go with player or tax');
  });

  test('a single-player reading refuses the group selector', () => {
    expect(
      messages({
        kind: 'sequence',
        effects: [
          OFFER,
          {
            kind: 'creaturesCantAttackYou',
            creatures: { types: ['creature'] },
            duration: 'untilYourNextTurn',
            player: { kind: 'putCountersThisWay' },
          },
        ],
      }).join(),
    ).toContain('reads one player');
  });
});

describe('heldByCounter', () => {
  const HELD: Effect = {
    kind: 'heldByCounter',
    objects: { kind: 'moved' },
    counter: 'duty',
    goaded: true,
    cantAttackYou: true,
    cantBlockYours: true,
  };
  const RETURN: Effect = {
    kind: 'moveToZone',
    objects: { kind: 'target', id: 't1' },
    to: 'battlefield',
    controller: 'owner',
    withCounters: { count: 1, counter: 'duty' },
  };

  test('the creature an earlier effect moved, with the three things it is held to', () => {
    expect(
      validateCard(
        singleFace({
          ...base,
          name: 'SYNTHETIC Test Instant',
          types: ['instant'],
          spell: {
            targets: [
              {
                id: 't1',
                what: {
                  kind: 'object',
                  filter: { zone: 'graveyard', types: ['creature'], controller: 'opponent' },
                },
              },
            ],
            effect: { kind: 'sequence', effects: [RETURN, HELD] },
          },
        }),
      ),
    ).toEqual([]);
  });

  test('a counter kind and at least one of the three are needed', () => {
    const none: Effect = {
      kind: 'heldByCounter',
      objects: { kind: 'moved' },
      counter: 'duty',
    };
    expect(messages({ kind: 'sequence', effects: [RETURN, none] }).join()).toContain(
      'at least one of the three',
    );
    expect(
      messages({ kind: 'sequence', effects: [RETURN, { ...HELD, counter: '' }] }).join(),
    ).toContain('names a kind of counter');
  });
});
