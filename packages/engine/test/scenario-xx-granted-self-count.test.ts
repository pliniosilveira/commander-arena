// A static ability that gives a group a static ability of its own that counts: Criminal Past, "Commander creatures you own have menace and \"This creature gets +X/+0, where X is the
// number of creature cards in your graveyard.\"". The cards here are SYNTHETIC (defined in this file); the real card goes through the parser in
// packages/cards/test/convert-grammar-engine-criminal-past.test.ts.
// Pins (rule numbers the repository's own comments already cite; the rules text is not in this worktree): CR 604.1 and 613.1f (a static ability a creature was given is its own, read after
// layer 6), CR 611.3a and 613.4c (a counted +N/+N of layer 7c follows the board), CR 903.3 (a commander is a card its owner designated), CR 108.3 (owner). "Your" in the given ability is
// the controller of the creature that has it, so a stolen commander counts the graveyard of whoever controls it now (Scryfall ruling, research).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { CardDefinition } from '../src/index';
import { validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';

const GROUP = {
  kind: 'filter',
  filter: { types: ['creature'], commander: 'yours' },
} as const;
const THIS = { kind: 'this' } as const;

const PAST = 'SYNTHETIC Past Deeds';
const past: CardDefinition = singleFace({
  name: PAST,
  manaCost: ['2', 'B'],
  types: ['enchantment'],
  supertypes: ['legendary'],
  subtypes: ['Background'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText:
    'Commander creatures you own have menace and "This creature gets +X/+0, where X is the number of creature cards in your graveyard."',
  abilities: [
    {
      kind: 'static',
      static: { kind: 'grantKeyword', subject: GROUP, keyword: { kind: 'menace' } },
    },
    {
      kind: 'static',
      static: {
        kind: 'grantAbility',
        subject: GROUP,
        ability: {
          kind: 'static',
          static: {
            kind: 'modifyPt',
            subject: THIS,
            power: {
              kind: 'countOf',
              filter: { types: ['creature'], zone: 'graveyard', controller: 'you' },
            },
            toughness: 0,
          },
        },
      },
    },
  ],
});

const CMD = 'Serra Angel'; // 4/4
const CMD2 = 'Isamaru, Hound of Konda'; // 2/2
const PLAIN = 'Grizzly Bears'; // 2/2
const LIBRARY = Array.from({ length: 6 }, () => 'Plains');

const stats = (g: ReturnType<ReturnType<typeof board>['build']>, label: string) => {
  const d = derive(g.state, g.object(label));
  return {
    pt: `${d.power}/${d.toughness}`,
    menace: d.abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'menace'),
  };
};

const board = (seats: 2 | 3 | 4 = 2) =>
  scenario({ seats })
    .define(past)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(PAST)
    .battlefield(CMD, { label: 'cmd', commander: true })
    .battlefield(PLAIN, { label: 'plain' })
    .seat(1)
    .library(...LIBRARY);

describe('the card is valid', () => {
  test('validateCard finds nothing wrong', () => {
    expect(validateCard(past)).toEqual([]);
  });
});

describe('a counted static ability the group is given (CR 604.1, 613.1f, 611.3a)', () => {
  test('with no creature card in the graveyard the commander has menace and +0/+0', () => {
    const g = board().at('precombatMain').build();
    expect(stats(g, 'cmd')).toEqual({ pt: '4/4', menace: true });
  });

  test('+X/+0 follows the creature cards in the graveyard of the controller, not other cards', () => {
    const g = board()
      .seat(0)
      .graveyard('Grizzly Bears', 'Grizzly Bears', 'Plains')
      .at('precombatMain')
      .build();
    expect(stats(g, 'cmd')).toEqual({ pt: '6/4', menace: true });
  });

  test('a creature that is not a commander is unaffected', () => {
    const g = board().seat(0).graveyard('Grizzly Bears').at('precombatMain').build();
    expect(stats(g, 'plain')).toEqual({ pt: '2/2', menace: false });
  });

  test('the creature cards in an opponent graveyard do not count', () => {
    const g = board()
      .seat(1)
      .graveyard('Grizzly Bears', 'Grizzly Bears')
      .at('precombatMain')
      .build();
    expect(stats(g, 'cmd')).toEqual({ pt: '4/4', menace: true });
  });

  test('two commanders (partner): each has the ability and counts the same graveyard', () => {
    const g = scenario()
      .define(past)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(PAST)
      .battlefield(CMD, { label: 'one', commander: true })
      .battlefield(CMD2, { label: 'two', commander: true })
      .graveyard('Grizzly Bears')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain')
      .build();
    expect(stats(g, 'one')).toEqual({ pt: '5/4', menace: true });
    expect(stats(g, 'two')).toEqual({ pt: '3/2', menace: true });
  });
});

describe('a stolen commander (Scryfall ruling: the graveyard of the player who controls it)', () => {
  test.each([2, 3, 4] as const)(
    '%s seats: a commander seat 0 owns that seat 1 controls',
    (seats) => {
      const b = scenario({ seats })
        .define(past)
        .seat(0)
        .library(...LIBRARY)
        .battlefield(PAST)
        .graveyard('Grizzly Bears')
        .battlefield(CMD, { label: 'stolen', commander: true, controller: 1 })
        .seat(1)
        .library(...LIBRARY)
        .graveyard('Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears');
      for (let seat = 2; seat < seats; seat += 1) {
        b.seat(seat as 2 | 3).library(...LIBRARY);
      }
      const g = b.at('precombatMain').build();
      expect(stats(g, 'stolen')).toEqual({ pt: '7/4', menace: true });
    },
  );
});
