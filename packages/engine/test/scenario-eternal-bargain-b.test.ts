// The Eternal Bargain deck, group B: exchange of power (CR 701.12g, 613.4b), "can't be blocked" while the defending player has the most creatures (CR 508.5, 509.1b), a creature
// chosen from the next player around the table (CR 101.4, 613.1b), a tempting offer of returns from graveyards (CR 101.4, 608.2d) and a look at the top cards paid for with life
// (CR 119.4, 701.24). Every card here is SYNTHETIC and defined here.
import { describe, expect, test } from 'vitest';
import type { CardDefinition } from '../src/cards/definition';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { libraryNames } from './scry-helpers';

const BEARS = 'Grizzly Bears';
const ELEPHANT = 'SYNTHETIC Elephant';
const MONK = 'SYNTHETIC Monk';
const HORROR = 'SYNTHETIC Horror';
const ORDER = 'SYNTHETIC Succession';
const TEMPT = 'SYNTHETIC Tempting';
const VAULT = 'SYNTHETIC Vault';

const creature = (name: string, power: number, toughness: number, extra: object = {}) =>
  singleFaceCard({
    name,
    manaCost: ['G'],
    types: ['creature'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: name,
    power,
    toughness,
    ...extra,
  });

const sorcery = (name: string, effect: NonNullable<CardDefinition['faces'][number]['spell']>) =>
  singleFaceCard({
    name,
    manaCost: ['U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: name,
    spell: effect,
  });

const ELEPHANT_CARD = creature(ELEPHANT, 5, 6);

const MONK_CARD = creature(MONK, 0, 2, {
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'blocks', what: { kind: 'this' } },
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], blockedBySource: true },
          },
        },
      ],
      effect: {
        kind: 'exchangePower',
        first: { kind: 'this' },
        second: { kind: 'target', id: 't1' },
        duration: 'thisCombat',
      },
    },
  ],
});

const HORROR_CARD = creature(HORROR, 4, 4, {
  abilities: [
    {
      kind: 'static',
      static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'cantBeBlocked' },
      condition: { kind: 'defendingPlayerControlsMostCreatures' },
    },
  ],
});

const ORDER_CARD = sorcery(ORDER, {
  effect: {
    kind: 'chooseOne',
    options: (['left', 'right'] as const).map((direction) => ({
      label: direction,
      effect: {
        kind: 'eachPlayerChoosesFromNext' as const,
        filter: { zone: 'battlefield' as const, types: ['creature' as const] },
        direction,
      },
    })),
  },
});

const RETURN_ONE = {
  kind: 'moveToZone',
  objects: {
    kind: 'choose',
    filter: { zone: 'graveyard', types: ['creature'], controller: 'you' },
  },
  to: 'battlefield',
} as const;

const TEMPT_CARD = sorcery(TEMPT, {
  effect: {
    kind: 'sequence',
    effects: [
      RETURN_ONE,
      {
        kind: 'eachPlayerMayPutFromHand',
        players: { kind: 'eachOpponent' },
        filter: { zone: 'graveyard', types: ['creature'], controller: 'you' },
      },
      { kind: 'repeat', times: { kind: 'thisWay', what: 'playersPut' }, effect: RETURN_ONE },
    ],
  },
});

const VAULT_CARD = sorcery(VAULT, { effect: { kind: 'lookPayLifeRedraw', count: 5, life: 1 } });

const CARDS = [ELEPHANT_CARD, MONK_CARD, HORROR_CARD, ORDER_CARD, TEMPT_CARD, VAULT_CARD];

const start = (seats: number) => {
  const b = scenario({ seats });
  for (const c of CARDS) b.define(c);
  return b;
};

describe('exchange the power of this creature and the one it blocks (CR 701.12g, 613.4b)', () => {
  const combat = () => {
    const b = start(3);
    b.seat(1).battlefield(MONK);
    b.seat(0).battlefield(ELEPHANT, BEARS);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([ELEPHANT, BEARS], { player: 1 });
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: MONK, attacker: ELEPHANT }]);
    return g;
  };

  test('only a creature the source is blocking can be targeted, and the powers swap', () => {
    const g = combat();
    g.passAll();
    g.expect.pt(MONK, 5, 2);
    g.expect.pt(ELEPHANT, 0, 6);
    g.expect.pt(BEARS, 2, 2);
    g.expect.invariants();
  });

  test('the exchange ends with the combat phase', () => {
    const g = combat();
    g.passAll();
    g.advanceTo('postcombatMain');
    g.expect.zone(ELEPHANT, 'battlefield', { seat: 0 });
    g.expect.pt(ELEPHANT, 5, 6);
  });
});

describe('cannot be blocked while the defending player has the most creatures (CR 508.5, 509.1b)', () => {
  // Seat 0 attacks seat 1 with the Horror; seats hold the given numbers of Bears.
  const attacked = (defender: number, third: number) => {
    const b = start(3);
    b.seat(0).battlefield(HORROR);
    b.seat(1).battlefield(...Array(defender).fill(BEARS));
    b.seat(2).battlefield(...Array(third).fill(BEARS));
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(HORROR, { player: 1 });
    g.advanceTo('declareBlockers');
    return g;
  };
  const canBlock = (g: ReturnType<typeof attacked>) =>
    g.act(1).try.declareBlockers([{ blocker: { name: BEARS, seat: 1, nth: 0 }, attacker: HORROR }])
      .ok;

  test('the defending player alone has the most: no block', () => {
    expect(canBlock(attacked(3, 2))).toBe(false);
  });

  test('tied for the most: no block', () => {
    expect(canBlock(attacked(2, 2))).toBe(false);
  });

  test('a third player has more: the block is legal', () => {
    expect(canBlock(attacked(1, 2))).toBe(true);
  });

  test('a creature counts for who controls it, not who owns it', () => {
    const b = start(3);
    b.seat(0).battlefield(HORROR);
    // Seat 2 owns two Bears, one of which seat 1 controls: two against one.
    b.seat(1).battlefield(BEARS);
    b.seat(2).battlefield(BEARS, { controller: 1 });
    b.seat(2).battlefield(BEARS);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(HORROR, { player: 1 });
    g.advanceTo('declareBlockers');
    expect(canBlock(g)).toBe(false);
  });

  test('the attacking player counts too', () => {
    const b = start(3);
    b.seat(0).battlefield(HORROR, BEARS, BEARS);
    b.seat(1).battlefield(BEARS, BEARS);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(HORROR, { player: 1 });
    g.advanceTo('declareBlockers');
    expect(
      g
        .act(1)
        .try.declareBlockers([{ blocker: { name: BEARS, seat: 1, nth: 0 }, attacker: HORROR }]).ok,
    ).toBe(true);
  });
});

describe('each player chooses a creature of the next player that way (CR 101.4, 613.1b)', () => {
  const board = () => {
    const b = start(4);
    b.seat(0).hand(ORDER).pool('U').battlefield(BEARS);
    b.seat(1).battlefield(ELEPHANT);
    b.seat(2).battlefield(HORROR);
    b.seat(3).battlefield(MONK);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(ORDER, { pay: true });
    g.passAll();
    return g;
  };

  test('left: each takes from the next seat, chosen in that order, all at once', () => {
    const g = board();
    g.act(0).chooseOption('left');
    for (const [seat, name, from] of [
      [0, ELEPHANT, 1],
      [1, HORROR, 2],
      [2, MONK, 3],
      [3, BEARS, 0],
    ] as const) {
      g.expect.pending('choosePermanent', seat);
      // Nothing changes until the last player has chosen.
      g.expect.zone(ELEPHANT, 'battlefield', { seat: 1 });
      g.act(seat).choosePermanents({ name, seat: from });
    }
    g.expect.zone(ELEPHANT, 'battlefield', { seat: 0 });
    g.expect.zone(HORROR, 'battlefield', { seat: 1 });
    g.expect.zone(MONK, 'battlefield', { seat: 2 });
    g.expect.zone(BEARS, 'battlefield', { seat: 3 });
    g.expect.invariants();
  });

  test('right: each takes from the previous seat', () => {
    const g = board();
    g.act(0).chooseOption('right');
    for (const [seat, name, from] of [
      [0, MONK, 3],
      [3, HORROR, 2],
      [2, ELEPHANT, 1],
      [1, BEARS, 0],
    ] as const) {
      g.expect.pending('choosePermanent', seat);
      g.act(seat).choosePermanents({ name, seat: from });
    }
    g.expect.zone(MONK, 'battlefield', { seat: 0 });
    g.expect.zone(HORROR, 'battlefield', { seat: 3 });
    g.expect.zone(ELEPHANT, 'battlefield', { seat: 2 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });

  test('a player whose neighbour has no creature gains nothing', () => {
    const b = start(3);
    b.seat(0).hand(ORDER).pool('U');
    b.seat(2).battlefield(HORROR);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(ORDER, { pay: true });
    g.passAll();
    g.act(0).chooseOption('left');
    g.expect.pending('choosePermanent', 1);
    g.act(1).choosePermanents({ name: HORROR, seat: 2 });
    g.expect.zone(HORROR, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });
});

describe('a tempting offer of returns (CR 101.4, 608.2d)', () => {
  const board = () => {
    const b = start(3);
    b.seat(0).hand(TEMPT).pool('U').graveyard(ELEPHANT, BEARS, HORROR);
    b.seat(1).graveyard(MONK);
    b.seat(2).graveyard(BEARS);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(TEMPT, { pay: true });
    g.passAll();
    g.act(0).chooseCards({ name: ELEPHANT, seat: 0 });
    return g;
  };

  test('one acceptance: the opponent gets a creature and the caster one more', () => {
    const g = board();
    g.expect.pending('chooseCards', 1);
    g.act(1).chooseCards({ name: MONK, seat: 1 });
    g.expect.pending('chooseCards', 2);
    g.act(2).chooseCards();
    g.act(0).chooseCards({ name: HORROR, seat: 0 });
    g.expect.zone(ELEPHANT, 'battlefield', { seat: 0 });
    g.expect.zone(HORROR, 'battlefield', { seat: 0 });
    g.expect.zone(MONK, 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test('both accept: the caster returns two more; nobody accepts: none', () => {
    const g = board();
    g.act(1).chooseCards({ name: MONK, seat: 1 });
    g.act(2).chooseCards({ name: BEARS, seat: 2 });
    // Two acceptances: the caster returns twice, the last with a single card left without asking.
    g.act(0).chooseCards({ name: HORROR, seat: 0 });
    g.expect.zone(HORROR, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });

    const h = board();
    h.act(1).chooseCards();
    h.act(2).chooseCards();
    h.expect.zone(HORROR, 'graveyard', { seat: 0 });
    h.expect.zone(MONK, 'graveyard', { seat: 1 });
  });
});

describe('look at the top five, pay 1 life to see the next ones (CR 119.4, 701.24, 401.4)', () => {
  const CARDS_IN_ORDER = [BEARS, ELEPHANT, HORROR, MONK, 'Forest', 'Island', 'Swamp'];
  const board = (life: number) => {
    const b = start(3);
    b.seat(0)
      .hand(VAULT)
      .pool('U')
      .life(life)
      .library(...CARDS_IN_ORDER);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(VAULT, { pay: true });
    g.passAll();
    return g;
  };
  const top5 = CARDS_IN_ORDER.slice(0, 5);

  test('keeping shuffles the rest and leaves the chosen order on top', () => {
    const g = board(20);
    g.expect.pending('arrangeCards', 0);
    g.act(0).arrange({ top: [MONK, BEARS, ELEPHANT, HORROR, 'Forest'] });
    expect(libraryNames(g).slice(0, 5)).toEqual([MONK, BEARS, ELEPHANT, HORROR, 'Forest']);
    g.expect.life(0, 20);
    g.expect.invariants();
  });

  test('paying 1 life puts them on the bottom and looks at the next five', () => {
    const g = board(20);
    g.act(0).arrange({ top: [], other: top5 });
    g.expect.life(0, 19);
    g.expect.pending('arrangeCards', 0);
    // The next five are the two not yet seen, then the first cards of the old five.
    g.act(0).arrange({ top: ['Island', 'Swamp', BEARS, ELEPHANT, HORROR] });
    expect(libraryNames(g).slice(0, 5)).toEqual(['Island', 'Swamp', BEARS, ELEPHANT, HORROR]);
    g.expect.life(0, 19);
    g.expect.invariants();
  });

  test('the cards are never split between the piles', () => {
    const g = board(20);
    const looked = g.state.pending?.kind === 'arrangeCards' ? g.state.pending.cards : [];
    const split = {
      kind: 'arrangeCards',
      top: looked.slice(0, 2),
      other: looked.slice(2),
    } as const;
    expect(looked).toHaveLength(5);
    expect(g.act(0).try.action(split).ok).toBe(false);
  });

  test('a player with no life to pay can only keep', () => {
    const g = board(1);
    g.act(0).arrange({ top: [], other: top5 });
    // At 0 life only keeping is offered: the second look has no bottom pile.
    const second = g.state.pending?.kind === 'arrangeCards' ? g.state.pending : null;
    expect(second?.piles).toEqual(['top']);
    g.act(0).arrange({ top: ['Island', 'Swamp', BEARS, ELEPHANT, HORROR] });
    g.expect.life(0, 0);
    expect(g.state.pending?.kind).not.toBe('arrangeCards');
  });
});
