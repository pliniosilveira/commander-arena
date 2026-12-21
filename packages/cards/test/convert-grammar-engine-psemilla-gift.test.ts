// Two REAL cards of the golden corpus (issue 1165), read through the grammar only (no override) and played through applyAction in engine scenarios, for 2, 3 and 4 seats:
// - Crumb and Get It: "Gift a Food" (CR 702.174a, 702.174b, 702.174d, 702.174j: the chosen opponent creates a Food token, CR 111.10b, before the spell's other effects), then "+2/+2"
//   and, only if the gift was promised, indestructible.
// - Inspiring Leader: `Commander creatures you own have "Creature tokens you control get +2/+2."` (CR 113.10, 604.1, 613.1f, 903.3): each commander creature its owner controls has the
//   quoted static ability as its own, so "you" is that creature's controller (CR 109.5).
// The token makers are SYNTHETIC (built by the grammar from invented text).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';
import { read, readAll } from './parser-p5-helpers';

const CRUMB = real('Crumb and Get It');
const LEADER = real('Inspiring Leader');
const SOLDIERS = parsed(
  'SYNTHETIC Soldier Call',
  'Instant',
  'Create two 1/1 white Soldier creature tokens.',
  { manaCost: '{W}', colors: ['W'] },
);
const FILLER = Array.from({ length: 8 }, () => 'Plains');
const BEARS = 'Grizzly Bears'; // 2/2
const ANGEL = 'Serra Angel'; // 4/4 flying vigilance
const ISAMARU = 'Isamaru, Hound of Konda'; // 2/2

type Seats = 2 | 3 | 4;

describe('the real cards read whole', () => {
  test.each([CRUMB, LEADER])('$name is valid', (def) => {
    expect(validateCard(def)).toEqual([]);
  });

  test('Crumb and Get It: a Food gift, +2/+2, and indestructible only if the gift was promised', () => {
    const face = CRUMB.faces[0];
    expect(face?.abilities).toEqual([{ kind: 'keyword', keyword: { kind: 'gift', gift: 'food' } }]);
    expect(face?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'modifyPt', objects: { kind: 'target', id: 't1' }, power: 2, toughness: 2 },
        {
          kind: 'conditional',
          condition: { kind: 'giftPromised' },
          effect: { kind: 'grantKeyword', keyword: { kind: 'indestructible' } },
        },
      ],
    });
  });

  test('Inspiring Leader: the commander creatures its owner owns are given a static "+2/+2" for creature tokens', () => {
    expect(LEADER.faces[0]?.abilities).toMatchObject([
      {
        kind: 'static',
        static: {
          kind: 'grantAbility',
          subject: { kind: 'filter', filter: { types: ['creature'], commander: 'yours' } },
          ability: {
            kind: 'static',
            static: {
              kind: 'modifyPt',
              subject: {
                kind: 'filter',
                filter: { types: ['creature'], token: true, controller: 'you' },
              },
              power: 2,
              toughness: 2,
            },
          },
        },
      },
    ]);
  });
});

describe('a group given a static "+N/+N" or keyword for another group (SYNTHETIC lines)', () => {
  test('"Legendary creatures you control have \\"Other creatures you control have vigilance.\\"" is read', () => {
    expect(
      readAll(
        'Legendary creatures you control have "Other creatures you control have vigilance."',
        'enchantment',
      ).abilities,
    ).toMatchObject([
      {
        kind: 'static',
        static: {
          kind: 'grantAbility',
          subject: { kind: 'filter' },
          ability: {
            kind: 'static',
            static: {
              kind: 'grantKeyword',
              subject: { kind: 'filter', other: true },
              keyword: { kind: 'vigilance' },
            },
          },
        },
      },
    ]);
  });

  test('a receiver group named by a keyword is not read: the keyword it gives could change the group (CR 613.8)', () => {
    expect(
      read(
        'Creatures you control with flying have "Other creatures you control have flying."',
        'enchantment',
      ).unparsed,
    ).toHaveLength(1);
  });
});

/** Seat 0 casts Crumb and Get It on its Bears; every other seat has only a library. */
const crumbGame = (seats: Seats) => {
  const b = scenario({ seats })
    .define(CRUMB)
    .seat(0)
    .library(...FILLER)
    .hand(CRUMB.name)
    .battlefield('Plains')
    .battlefield(BEARS, { label: 'bears' });
  for (let seat = 1; seat < seats; seat += 1) b.seat(seat as 1 | 2 | 3).library(...FILLER);
  return b.at('precombatMain', { active: 0, priority: 0 }).build();
};

describe('Crumb and Get It plays (CR 702.174d, 702.174j)', () => {
  test('promised: the chosen opponent creates a Food; the creature gets +2/+2 and indestructible', () => {
    const g = crumbGame(2);
    g.act(0).cast(CRUMB.name, { gift: true, targets: ['bears'], pay: true });
    g.passAll();
    g.expect.zone('Food', 'battlefield', { seat: 1, count: 1 });
    g.expect.derived('Food', { types: ['artifact'], subtypes: ['Food'] });
    expect(g.object('Food').token).not.toBeNull();
    g.expect.pt('bears', 4, 4);
    g.expect.derived('bears', { keywords: ['indestructible'] });
    g.expect.noObject('Food', { seat: 0 });
  });

  test('not promised: no Food; +2/+2 only', () => {
    const g = crumbGame(2);
    g.act(0).cast(CRUMB.name, { gift: false, targets: ['bears'], pay: true });
    g.passAll();
    g.expect.noObject('Food');
    g.expect.pt('bears', 4, 4);
    g.expect.derived('bears', { keywords: [] });
  });

  test.each([3, 4] as const)(
    '%s seats: the Food goes to the opponent the gift was promised to, nobody else',
    (seats) => {
      const g = crumbGame(seats);
      // Decline the first opponent offered, promise the second (CR 702.174a: "you may choose an opponent").
      g.act(0).cast(CRUMB.name).gift(false).gift(true).targets(['bears']).pay();
      g.passAll();
      g.expect.zone('Food', 'battlefield', { seat: 2, count: 1 });
      g.expect.noObject('Food', { seat: 1 });
      if (seats === 4) g.expect.noObject('Food', { seat: 3 });
      g.expect.derived('bears', { keywords: ['indestructible'] });
    },
  );

  test('the Food is a real Food: its owner sacrifices it for 3 life (CR 111.10b)', () => {
    const g = scenario()
      .define(CRUMB)
      .seat(0)
      .library(...FILLER)
      .hand(CRUMB.name)
      .battlefield('Plains')
      .battlefield(BEARS, { label: 'bears' })
      .seat(1)
      .library(...FILLER)
      .battlefield('Plains', { count: 2 })
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
    g.act(0).cast(CRUMB.name, { gift: true, targets: ['bears'], pay: true });
    g.passAll();
    g.act(0).pass();
    g.act(1).activate('Food', { pay: true });
    g.passAll();
    g.expect.life(1, 43);
    g.expect.zone('Food', 'graveyard', { count: 0 });
    g.expect.noObject('Food', { zone: 'battlefield' });
  });
});

/** Seat 0: Inspiring Leader and its commander "cmd"; the token maker in hand. Every other seat has a commander of its own and a token maker. */
const leaderBoard = (seats: Seats = 2) => {
  const b = scenario({ seats })
    .define(LEADER)
    .define(SOLDIERS)
    .seat(0)
    .library(...FILLER)
    .hand(SOLDIERS.name)
    .battlefield('Plains')
    .battlefield(LEADER.name)
    .battlefield(ANGEL, { label: 'cmd', commander: true })
    .battlefield(BEARS, { label: 'plain' });
  for (let seat = 1; seat < seats; seat += 1) {
    b.seat(seat as 1 | 2 | 3)
      .library(...FILLER)
      .battlefield(ISAMARU, { label: `theirs${seat}`, commander: true });
  }
  return b;
};

describe('Inspiring Leader plays (CR 113.10, 604.1, 613.1f, 109.5, 903.3)', () => {
  test('with its commander on the battlefield, the creature tokens of its controller get +2/+2; other creatures do not', () => {
    const g = leaderBoard().at('precombatMain', { active: 0, priority: 0 }).build();
    g.act(0).cast(SOLDIERS.name, { pay: true });
    g.passAll();
    g.expect.zone('Soldier', 'battlefield', { seat: 0, count: 2 });
    for (const soldier of g.state.battlefield.filter(
      (id) => (g.state.objects[id]?.token ?? null) !== null,
    )) {
      g.expect.pt(soldier, 3, 3);
    }
    g.expect.pt('cmd', 4, 4);
    g.expect.pt('plain', 2, 2);
  });

  test('two commanders give it twice: each has the ability as its own', () => {
    const g = leaderBoard()
      .seat(0)
      .battlefield(ISAMARU, { label: 'second', commander: true })
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
    g.act(0).cast(SOLDIERS.name, { pay: true });
    g.passAll();
    const tokens = g.state.battlefield.filter(
      (id) => (g.state.objects[id]?.token ?? null) !== null,
    );
    expect(tokens).toHaveLength(2);
    for (const soldier of tokens) g.expect.pt(soldier, 5, 5);
  });

  test('with no commander on the battlefield, nothing is given', () => {
    const g = scenario()
      .define(LEADER)
      .define(SOLDIERS)
      .seat(0)
      .library(...FILLER)
      .hand(SOLDIERS.name)
      .battlefield('Plains')
      .battlefield(LEADER.name)
      .commander(ANGEL)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();
    g.act(0).cast(SOLDIERS.name, { pay: true });
    g.passAll();
    for (const soldier of g.state.battlefield.filter(
      (id) => (g.state.objects[id]?.token ?? null) !== null,
    )) {
      g.expect.pt(soldier, 1, 1);
    }
  });

  test('a commander it owns that an opponent controls gives the bonus to that opponent\'s tokens: "you" is the creature\'s controller', () => {
    const g = scenario({ seats: 3 })
      .define(LEADER)
      .define(SOLDIERS)
      .seat(0)
      .library(...FILLER)
      .battlefield(LEADER.name)
      .battlefield(ANGEL, { label: 'cmd', commander: true, controller: 2 })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .hand(SOLDIERS.name)
      .battlefield('Plains')
      .at('precombatMain', { active: 2, priority: 2 })
      .build();
    g.act(2).cast(SOLDIERS.name, { pay: true });
    g.passAll();
    const tokens = g.state.battlefield.filter(
      (id) => (g.state.objects[id]?.token ?? null) !== null,
    );
    expect(tokens).toHaveLength(2);
    for (const soldier of tokens) g.expect.pt(soldier, 3, 3);
  });

  test.each([2, 3, 4] as const)(
    '%s seats: the tokens of the other players are unaffected',
    (seats) => {
      const b = leaderBoard(seats);
      for (let seat = 1; seat < seats; seat += 1) {
        b.seat(seat as 1 | 2 | 3)
          .hand(SOLDIERS.name)
          .battlefield('Plains');
      }
      const g = b.at('precombatMain', { active: 1, priority: 1 }).build();
      g.act(1).cast(SOLDIERS.name, { pay: true });
      g.passAll();
      const tokens = g.state.battlefield.filter(
        (id) => (g.state.objects[id]?.token ?? null) !== null,
      );
      expect(tokens).toHaveLength(2);
      for (const soldier of tokens) g.expect.pt(soldier, 1, 1);
    },
  );
});
