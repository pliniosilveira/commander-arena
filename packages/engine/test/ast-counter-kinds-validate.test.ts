// Validation of the kinds of counters (issue 171, group G1; CR 122.1, 608.2c): the amount `counterKindsAmong`, the effect `forEachCounterKind` with the iterated kind `addCounters.counterKind`
// and the amount `eachKindCount` (only inside the loop), and `entersWithCounters.ofChosenOption`. Cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { type Ability, type CardDefinition, type Effect, validateCard } from '../src/index';
import { singleFaceCard } from './dsl-helpers';

function creature(...abilities: Ability[]): CardDefinition {
  return singleFaceCard({
    name: 'SYNTHETIC Kind Probe',
    manaCost: ['1'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    power: 1,
    toughness: 1,
    abilities,
  });
}

const etb = (effect: Effect): Ability => ({
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
  effect,
});
const messages = (card: CardDefinition) => validateCard(card).map((i) => i.message);

const SELF = { kind: 'this' } as const;
const FROM = { kind: 'among', filter: { controller: 'you' } } as const;
const putKind: Effect = {
  kind: 'addCounters',
  objects: SELF,
  counter: '',
  counterKind: { kind: 'iterated' },
  count: 1,
};

describe('forEachCounterKind', () => {
  test('puts a counter of the iterated kind', () => {
    expect(
      validateCard(creature(etb({ kind: 'forEachCounterKind', from: FROM, effect: putKind }))),
    ).toEqual([]);
  });

  test('the iterated kind and the count of it are only for the body of the loop', () => {
    expect(messages(creature(etb(putKind))).length).toBeGreaterThan(0);
    expect(
      messages(
        creature(
          etb({
            kind: 'addCounters',
            objects: SELF,
            counter: '+1/+1',
            count: { kind: 'eachKindCount' },
          }),
        ),
      ).length,
    ).toBeGreaterThan(0);
  });

  test('the count of a kind validates inside the loop', () => {
    expect(
      validateCard(
        creature(
          etb({
            kind: 'forEachCounterKind',
            from: FROM,
            effect: {
              kind: 'addCounters',
              objects: SELF,
              counter: '',
              counterKind: { kind: 'iterated' },
              count: { kind: 'eachKindCount' },
            },
          }),
        ),
      ),
    ).toEqual([]);
  });

  test('a named kind cannot go with the iterated kind', () => {
    expect(
      messages(
        creature(
          etb({
            kind: 'forEachCounterKind',
            from: FROM,
            effect: { ...putKind, counter: '+1/+1' } as Effect,
          }),
        ),
      ).length,
    ).toBeGreaterThan(0);
  });
});

describe('counterKindsAmong and entersWithCounters.ofChosenOption', () => {
  test('the number of kinds among permanents is an amount', () => {
    expect(
      validateCard(
        creature(
          etb({
            kind: 'draw',
            player: { kind: 'you' },
            count: { kind: 'counterKindsAmong', filter: { controller: 'you' } },
          }),
        ),
      ),
    ).toEqual([]);
  });

  test('a creature enters with a counter of the kind it chose', () => {
    const card = creature(
      {
        kind: 'replacement',
        replacement: { kind: 'asEntersChoose', what: 'option', options: ['a', 'b'] },
      },
      {
        kind: 'replacement',
        replacement: { kind: 'entersWithCounters', counter: '', count: 1, ofChosenOption: true },
      },
    );
    expect(validateCard(card)).toEqual([]);
  });

  test('ofChosenOption goes with an empty counter name', () => {
    const card = creature({
      kind: 'replacement',
      replacement: { kind: 'entersWithCounters', counter: '+1/+1', count: 1, ofChosenOption: true },
    });
    expect(messages(card).length).toBeGreaterThan(0);
  });
});

// Group G2 (Aven Courier, Contractual Safeguard, Crystalline Giant): `chooseCounterKind` and the chosen kind `addCounters.counterKind`.
describe('chooseCounterKind', () => {
  const choose: Effect = { kind: 'chooseCounterKind', from: FROM };
  const putChosen: Effect = {
    kind: 'addCounters',
    objects: SELF,
    counter: '',
    counterKind: { kind: 'chosen' },
    count: 1,
  };
  const seq = (...effects: Effect[]): Effect => ({ kind: 'sequence', effects });

  test('a kind chosen, then put: valid, from a group, from a creature or from a list at random', () => {
    expect(validateCard(creature(etb(seq(choose, putChosen))))).toEqual([]);
    expect(
      validateCard(
        creature(
          etb(
            seq(
              {
                kind: 'chooseCounterKind',
                random: true,
                from: { kind: 'listed', kinds: ['flying', '+1/+1'], missingOn: SELF },
              },
              putChosen,
            ),
          ),
        ),
      ),
    ).toEqual([]);
    expect(
      validateCard(
        creature(
          etb(
            seq(
              { kind: 'chooseCounterKind', from: { kind: 'on', objects: SELF } },
              { ...putChosen, ifLacking: true },
            ),
          ),
        ),
      ),
    ).toEqual([]);
  });

  test('the chosen kind is only read after a chooseCounterKind in the same sequence', () => {
    expect(messages(creature(etb(putChosen))).length).toBeGreaterThan(0);
    expect(messages(creature(etb(seq(putChosen, choose)))).length).toBeGreaterThan(0);
  });

  test('ifLacking goes with the chosen kind, a list names kinds, and the loop does not read a list', () => {
    expect(
      messages(
        creature(
          etb(
            seq(choose, {
              kind: 'addCounters',
              objects: SELF,
              counter: '+1/+1',
              count: 1,
              ifLacking: true,
            }),
          ),
        ),
      ).length,
    ).toBeGreaterThan(0);
    expect(
      messages(
        creature(
          etb({
            kind: 'chooseCounterKind',
            from: { kind: 'listed', kinds: [], missingOn: SELF },
          }),
        ),
      ).length,
    ).toBeGreaterThan(0);
    expect(
      messages(
        creature(
          etb({
            kind: 'forEachCounterKind',
            from: { kind: 'listed', kinds: ['flying'], missingOn: SELF },
            effect: putKind,
          }),
        ),
      ).length,
    ).toBeGreaterThan(0);
  });
});

describe('removeCounters of the chosen kind (Thrull Parasite)', () => {
  const choose: Effect = { kind: 'chooseCounterKind', from: { kind: 'on', objects: SELF } };
  const removeChosen: Effect = {
    kind: 'removeCounters',
    objects: SELF,
    counter: '',
    count: 1,
    counterKind: { kind: 'chosen' },
  };

  test('removes a counter of the kind a chooseCounterKind chose before it in the sequence', () => {
    expect(
      validateCard(creature(etb({ kind: 'sequence', effects: [choose, removeChosen] }))),
    ).toEqual([]);
  });

  test('is refused with no chooseCounterKind before it, with an iterated kind, or with a named kind', () => {
    expect(messages(creature(etb(removeChosen))).length).toBeGreaterThan(0);
    expect(
      messages(
        creature(
          etb({
            kind: 'sequence',
            effects: [
              choose,
              { ...removeChosen, counterKind: { kind: 'iterated' } } as unknown as Effect,
            ],
          }),
        ),
      ).length,
    ).toBeGreaterThan(0);
    expect(
      messages(
        creature(
          etb({
            kind: 'sequence',
            effects: [choose, { ...removeChosen, counter: '+1/+1' }],
          }),
        ),
      ).length,
    ).toBeGreaterThan(0);
  });
});
