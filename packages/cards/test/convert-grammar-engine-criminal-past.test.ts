// "Commander creatures you own have menace and \"This creature gets +X/+0, where X is the number of creature cards in your graveyard.\"" (Criminal Past, CR 604.1, 613.1f, 611.3a, 903.3,
// 108.3): a REAL card of the golden corpus read through the grammar only (no override), defined in an engine scenario and played through applyAction. Rulings (Scryfall, research): "your
// graveyard" is read for the controller of the creature that has the ability, so a commander you own that an opponent controls counts that player's graveyard; each commander creature
// you own has it; a Background that is a commander is not a creature. CR text was not in the repository when this was written: only the rules the code already cites are named.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = cards.find((c) => c.name === 'Criminal Past');
if (golden === undefined) throw new Error('Criminal Past is not in the golden corpus');
const PAST = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const NAME = golden.name;
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;
const BEARS = 'Grizzly Bears'; // 2/2
const ANGEL = 'Serra Angel'; // 4/4 flying vigilance
const ISAMARU = 'Isamaru, Hound of Konda'; // 2/2

type Seats = 2 | 3 | 4;

/** Seat 0: Criminal Past, its commander "cmd" and a plain creature; the other seats have a commander of their own. */
const board = (seats: Seats = 2) => {
  const b = scenario({ seats })
    .define(PAST.definition)
    .seat(0)
    .library(...FILLER)
    .battlefield(NAME)
    .battlefield(ANGEL, { label: 'cmd', commander: true })
    .battlefield(BEARS, { label: 'plain' });
  for (let seat = 1; seat < seats; seat += 1) {
    b.seat(seat as 1 | 2 | 3)
      .library(...FILLER)
      .battlefield(ISAMARU, { label: `theirs${seat}`, commander: true });
  }
  return b;
};

describe('Criminal Past reads', () => {
  test('supported, nothing unparsed, validateCard clean', () => {
    expect(PAST.support.status).toBe('supported');
    expect(PAST.support.unparsed).toEqual([]);
    expect(validateCard(PAST.definition)).toEqual([]);
  });

  test('menace and a given counted +X/+0 for the commander creatures its controller owns', () => {
    const abilities = PAST.definition.faces[0]?.abilities ?? [];
    const group = { kind: 'filter', filter: { types: ['creature'], commander: 'yours' } };
    expect(abilities).toMatchObject([
      {
        kind: 'static',
        static: { kind: 'grantKeyword', subject: group, keyword: { kind: 'menace' } },
      },
      {
        kind: 'static',
        static: {
          kind: 'grantAbility',
          subject: group,
          ability: {
            kind: 'static',
            static: {
              kind: 'modifyPt',
              subject: { kind: 'this' },
              power: {
                kind: 'countOf',
                filter: { zone: 'graveyard', types: ['creature'], controller: 'you' },
              },
              toughness: 0,
            },
          },
        },
      },
    ]);
  });
});

describe('Criminal Past plays (CR 604.1, 613.1f, 611.3a, 903.3)', () => {
  test('the commander has menace and +0/+0 with no creature card in the graveyard', () => {
    const g = board().at('precombatMain', { active: 0 }).build();
    g.expect.derived('cmd', { keywords: ['flying', 'vigilance', 'menace'] });
    g.expect.pt('cmd', 4, 4);
  });

  test('+X/+0 grows as creature cards enter the graveyard of its controller, other cards do not count', () => {
    const g = board().seat(0).graveyard(BEARS, 'Plains').at('precombatMain', { active: 0 }).build();
    g.expect.pt('cmd', 5, 4);
    g.expect.derived('cmd', { keywords: ['flying', 'vigilance', 'menace'] });
  });

  test('a creature that dies adds to X: the count follows the board', () => {
    const g = board()
      .seat(0)
      .hand('Murder')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt('cmd', 4, 4);
    g.act(0).cast('Murder', { targets: [{ name: BEARS }], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.pt('cmd', 5, 4);
  });

  test('a creature that is not a commander is unaffected', () => {
    const g = board().seat(0).graveyard(BEARS).at('precombatMain', { active: 0 }).build();
    g.expect.derived('plain', { keywords: [] });
    g.expect.pt('plain', 2, 2);
  });

  test('a second commander (partner) has it too', () => {
    const g = board()
      .seat(0)
      .battlefield(ISAMARU, { label: 'second', commander: true })
      .graveyard(BEARS)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt('cmd', 5, 4);
    g.expect.pt('second', 3, 2);
    g.expect.derived('second', { keywords: ['menace'] });
  });

  test('a commander still in the command zone is not on the battlefield: nothing is given to it', () => {
    const g = scenario()
      .define(PAST.definition)
      .seat(0)
      .library(...FILLER)
      .battlefield(NAME)
      .commander(ANGEL)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.zone(ANGEL, 'command', { seat: 0 });
  });

  test.each([2, 3, 4] as const)(
    '%s seats: only the commanders its controller owns; the graveyards of the others are not read',
    (seats) => {
      const b = board(seats).seat(0).graveyard(BEARS);
      for (let seat = 1; seat < seats; seat += 1) {
        b.seat(seat as 1 | 2 | 3).graveyard(BEARS, BEARS, BEARS);
      }
      const g = b.at('precombatMain', { active: 0 }).build();
      g.expect.pt('cmd', 5, 4);
      for (let seat = 1; seat < seats; seat += 1) {
        g.expect.derived(`theirs${seat}`, { keywords: [] });
        g.expect.pt(`theirs${seat}`, 2, 2);
      }
    },
  );

  test.each([2, 3, 4] as const)(
    '%s seats: a commander seat 0 owns that seat 1 controls counts the graveyard of seat 1 (Scryfall ruling)',
    (seats) => {
      const b = scenario({ seats })
        .define(PAST.definition)
        .seat(0)
        .library(...FILLER)
        .battlefield(NAME)
        .graveyard(BEARS)
        .battlefield(ANGEL, { label: 'stolen', commander: true, controller: 1 })
        .seat(1)
        .library(...FILLER)
        .graveyard(BEARS, BEARS, BEARS);
      for (let seat = 2; seat < seats; seat += 1) b.seat(seat as 2 | 3).library(...FILLER);
      const g = b.at('precombatMain', { active: 0 }).build();
      g.expect.derived('stolen', { keywords: ['flying', 'vigilance', 'menace'] });
      g.expect.pt('stolen', 7, 4);
    },
  );

  test('a commander another seat owns that seat 0 controls is not given it: owned, not controlled', () => {
    const g = scenario({ seats: 3 })
      .define(PAST.definition)
      .seat(0)
      .library(...FILLER)
      .battlefield(NAME)
      .graveyard(BEARS)
      .seat(1)
      .library(...FILLER)
      .battlefield(ISAMARU, { label: 'borrowed', commander: true, controller: 0 })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.derived('borrowed', { keywords: [] });
    g.expect.pt('borrowed', 2, 2);
  });
});
