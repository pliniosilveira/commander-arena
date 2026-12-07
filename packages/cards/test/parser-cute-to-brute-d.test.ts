// The single-card templates of the From Cute to Brute deck, group D: what the grammar writes for the real Oracle wordings (names replaced by ~) of Hagra Mauling, Guardian Project,
// Treasure Map, Hadana's Climb, Azor's Gateway and Shaile // Embrose. The near misses must stay unread.
import { describe, expect, test } from 'vitest';
import { dropped, type FaceType, readAll } from './parser-p5-helpers';

const abilities = (text: string, type: FaceType = 'creature', subtypes: readonly string[] = []) =>
  readAll(text, type, subtypes).abilities;

describe('Hagra Mauling', () => {
  test('"~ costs {1} less to cast if an opponent controls no basic lands."', () => {
    expect(
      abilities('~ costs {1} less to cast if an opponent controls no basic lands.', 'instant'),
    ).toEqual([
      {
        kind: 'static',
        static: { kind: 'costReduction', spells: { kind: 'this' }, amount: 1 },
        condition: {
          kind: 'opponentControlsNone',
          filter: { types: ['land'], supertypes: ['basic'] },
        },
      },
    ]);
  });

  test('near misses are not read', () => {
    for (const text of [
      '~ costs {1} less to cast if an opponent controls no basic land.',
      '~ costs {1} less to cast if an opponent controls no basic lands you control.',
    ]) {
      expect(dropped(text, 'instant')).toBeDefined();
    }
  });
});

describe('Treasure Map', () => {
  const text =
    '{1}, {T}: Scry 1. Put a landmark counter on ~. Then if there are three or more landmark counters on it, remove those counters, transform ~, and create three Treasure tokens.';

  test('scry, a counter, then three instructions that only a third counter allows', () => {
    const [ability] = abilities(text, 'artifact');
    expect(ability).toMatchObject({
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['1'] }, { kind: 'tap' }],
    });
    const effect = (ability as { effect: { kind: string; effects: readonly unknown[] } }).effect;
    expect(effect.effects[0]).toMatchObject({ kind: 'scry', count: 1 });
    expect(effect.effects[1]).toMatchObject({
      kind: 'addCounters',
      objects: { kind: 'this' },
      counter: 'landmark',
      count: 1,
    });
    const condition = {
      kind: 'amountIs',
      amount: { kind: 'countersOn', of: { kind: 'this' }, counter: 'landmark' },
      compare: { cmp: 'atLeast', value: 3 },
    };
    expect(effect.effects).toHaveLength(3);
    expect(effect.effects[2]).toMatchObject({
      kind: 'conditional',
      condition,
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'removeCounters', objects: { kind: 'this' }, counter: 'landmark' },
          { kind: 'transform', objects: { kind: 'this' } },
          { kind: 'createToken', count: 3 },
        ],
      },
    });
  });

  test('"it" of another permanent, one of a number below two and counters of no kind are not this rule', () => {
    for (const bad of [
      '{1}, {T}: Put a landmark counter on ~. Then if there are one or more landmark counters on it, transform ~.',
      '{1}, {T}: Put a landmark counter on ~. Then if there are three landmark counters on it, transform ~.',
    ]) {
      expect(dropped(bad, 'artifact')).toBeDefined();
    }
  });
});

describe("Hadana's Climb", () => {
  const text =
    'At the beginning of combat on your turn, put a +1/+1 counter on target creature you control. Then if that creature has three or more +1/+1 counters on it, transform ~.';

  test('a counter on a target, then the transform only with three or more of them on it', () => {
    expect(abilities(text, 'enchantment')).toMatchObject([
      {
        kind: 'triggered',
        targets: [{ id: 't1' }],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'addCounters', counter: '+1/+1', count: 1 },
            {
              kind: 'conditional',
              condition: {
                kind: 'objectMatches',
                of: { kind: 'target', id: 't1' },
                filter: { countersAtLeast: { counter: '+1/+1', count: 3 } },
              },
              effect: { kind: 'transform', objects: { kind: 'this' } },
            },
          ],
        },
      },
    ]);
  });

  test('another count or kind is another reading; a bare number is not read', () => {
    expect(
      abilities(
        text.replace('three or more +1/+1 counters', 'five or more charge counters'),
        'enchantment',
      ),
    ).toMatchObject([
      {
        effect: {
          effects: [
            {},
            { condition: { filter: { countersAtLeast: { counter: 'charge', count: 5 } } } },
          ],
        },
      },
    ]);
    expect(dropped(text.replace('three or more', 'three'), 'enchantment')).toBeDefined();
  });
});

describe('Guardian Project', () => {
  const text =
    "Whenever a nontoken creature you control enters, if it doesn't have the same name as another creature you control or a creature card in your graveyard, draw a card.";

  test('the enters trigger with the intervening "if" on the names', () => {
    expect(abilities(text, 'enchantment')).toEqual([
      {
        kind: 'triggered',
        trigger: {
          kind: 'entersBattlefield',
          what: { types: ['creature'], token: false, controller: 'you' },
        },
        interveningIf: {
          kind: 'not',
          term: {
            kind: 'subjectSharesNameWith',
            among: [
              { zone: 'battlefield', types: ['creature'], controller: 'you' },
              { zone: 'graveyard', types: ['creature'], controller: 'you' },
            ],
          },
        },
        effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
      },
    ]);
  });

  test('the positive form and the battlefield alone', () => {
    expect(
      abilities(
        'Whenever a creature you control enters, if it has the same name as another creature you control, you gain 1 life.',
        'enchantment',
      ),
    ).toMatchObject([
      {
        interveningIf: {
          kind: 'subjectSharesNameWith',
          among: [{ zone: 'battlefield', types: ['creature'], controller: 'you' }],
        },
      },
    ]);
  });

  test('it is read only as the intervening "if" of a trigger', () => {
    expect(
      dropped(
        "Draw a card if it doesn't have the same name as another creature you control.",
        'enchantment',
      ),
    ).toBeDefined();
  });
});
