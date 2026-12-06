// "The greatest mana value among artifacts you control" (Glint Raker, Muzzio, Visionary Architect; the Mishra's Burnished Banner deck, issue 154), read by the grammar and run by the
// engine. The card wording is the real one, taken from the golden corpus ("this creature" for the name); every card here is SYNTHETIC and imported through the grammar, never a fixture.
// Rules pinned: CR 202.3 (mana value, a token copy has the mana value of what it copies, CR 707.2; a token that is no copy has none, CR 202.1b), CR 613.4c (a static +X/+0 follows the
// board), CR 107.3c (X is what the sentence defines it as), CR 701.20a and 701.20b (reveal), CR 608.2c and 608.2d (a card that must be put is put; "you may" is a choice), CR 401.2 and
// 401.4 (the owner arranges the cards put on the bottom), CR 510.2 and 120.2 (the damage of the event is what "that many" counts), CR 101.4 (three and four seats: only the artifacts
// you control count, and the damage may go to any opponent).
import { type ScenarioBuilder, type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const RAKER = parsed(
  'SYNTHETIC Parsed Glint Raker',
  'Creature — Drake',
  'Flying\nThis creature gets +X/+0, where X is the greatest mana value among artifacts you control.\nWhenever this creature deals combat damage to a player, you may reveal that many cards from the top of your library. Put an artifact card revealed this way into your hand and the rest into your graveyard.',
  { manaCost: '{3}{U}', colors: ['U'], power: '1', toughness: '3' },
);
const MUZZIO = parsed(
  'SYNTHETIC Parsed Muzzio',
  'Legendary Creature — Human Artificer',
  '{3}{U}, {T}: Look at the top X cards of your library, where X is the greatest mana value among artifacts you control. You may put an artifact card from among them onto the battlefield. Put the rest on the bottom of your library in any order.',
  { manaCost: '{1}{U}{U}', colors: ['U'], power: '1', toughness: '3' },
);
const IDOL_TWO = parsed('SYNTHETIC Idol Two', 'Artifact', '', { manaCost: '{2}', colors: [] });
const IDOL_FIVE = parsed('SYNTHETIC Idol Five', 'Artifact', '', { manaCost: '{5}', colors: [] });
const IDOL_SEVEN = parsed('SYNTHETIC Idol Seven', 'Artifact', '', { manaCost: '{7}', colors: [] });
const MIRROR = parsed(
  'SYNTHETIC Artifact Mirror',
  'Sorcery',
  "Create a token that's a copy of target artifact.",
  { manaCost: '{1}', colors: [] },
);

const FILLER = ['Island', 'Plains', 'Swamp', 'Forest', 'Mountain', 'Island', 'Plains', 'Swamp'];
const BEARS = 'Grizzly Bears';
const SOL = 'Sol Ring';

const base = (seats = 2): ScenarioBuilder => {
  const b = scenario({ seats })
    .define(RAKER)
    .define(MUZZIO)
    .define(IDOL_TWO)
    .define(IDOL_FIVE)
    .define(IDOL_SEVEN)
    .define(MIRROR);
  return b;
};

/** A game where seat 0 has `mine` on the battlefield and seat 1 `theirs`; every other seat has a library. */
function board(
  mine: readonly string[],
  theirs: readonly string[] = [],
  library: readonly string[] = FILLER,
  seats = 2,
  hand: readonly string[] = [],
): ScenarioGame {
  const b = base(seats)
    .seat(0)
    .battlefield(...mine)
    .hand(...hand);
  library.forEach((name, i) => {
    b.library(name, { label: `l${i}` });
  });
  for (let s = 1; s < seats; s += 1) {
    b.seat(s).library(...FILLER);
    if (s === 1 && theirs.length > 0) b.battlefield(...theirs);
  }
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
}

describe('the cards are supported', () => {
  test.each([RAKER, MUZZIO])('$name', (card) => {
    expect(card.faces[0]?.abilities.length).toBeGreaterThanOrEqual(1);
  });
});

describe('Glint Raker: +X/+0, where X is the greatest mana value among artifacts you control (CR 202.3, 613.4c)', () => {
  test('with no artifact it is the printed 1/3', () => {
    const g = board([RAKER.name, BEARS]);
    g.expect.pt(RAKER.name, 1, 3);
  });

  test('the greatest one counts, not the total: a mana value 1 and a mana value 5 give +5', () => {
    const g = board([RAKER.name, SOL, IDOL_FIVE.name]);
    g.expect.pt(RAKER.name, 6, 3);
  });

  test('a nonartifact does not count however high its mana value is', () => {
    const g = board([RAKER.name, 'Serra Angel']);
    g.expect.pt(RAKER.name, 1, 3);
  });

  test('an artifact an opponent controls does not count, with three seats and with four', () => {
    for (const seats of [2, 3, 4]) {
      const g = board([RAKER.name, IDOL_TWO.name], [IDOL_SEVEN.name], FILLER, seats);
      g.expect.pt(RAKER.name, 3, 3);
    }
  });

  test('a token that is a copy of an artifact has the mana value of what it copies (CR 707.2)', () => {
    const g = board([RAKER.name, 'Island', 'Island'], [IDOL_SEVEN.name], FILLER, 2, [MIRROR.name]);
    g.expect.pt(RAKER.name, 1, 3);
    g.act(0).cast(MIRROR.name, { targets: [IDOL_SEVEN.name], pay: true });
    g.passAll();
    // The copy is mine and the original is not: the amount follows the board.
    g.expect.pt(RAKER.name, 8, 3);
    g.expect.invariants();
  });
});

describe('Glint Raker: "reveal that many cards ... put an artifact card revealed this way into your hand and the rest into your graveyard"', () => {
  /** Raker with Sol Ring is 2/3: it deals 2 combat damage, so two cards are revealed. */
  const attack = (library: readonly string[], seats = 2, defender = 1): ScenarioGame => {
    const g = board([RAKER.name, SOL], [], library, seats);
    g.playCombat({
      attack: [{ attacker: RAKER.name, target: { player: defender } }],
      until: 'combatDamage',
    });
    return g;
  };

  const zoneOf = (g: ScenarioGame, label: string) => g.state.objects[g.id(label)]?.zone;

  test('the damage dealt is how many cards are revealed: two, so only the first two are looked at (CR 701.20a)', () => {
    const g = attack(['Island', IDOL_TWO.name, IDOL_FIVE.name, 'Forest']);
    g.expect.life(1, 38);
    g.passAll();
    g.act(0).accept();
    g.expect.pending('chooseCards', 0);
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected chooseCards');
    expect(d.looked).toEqual([g.id('l0'), g.id('l1')]);
    expect(d.reveal).toBe(true);
    // Only Idol Two of the two is an artifact card; the third card is not revealed.
    expect(d.legal).toEqual([g.id('l1')]);
    g.act(0).chooseCards('l1');
    expect(zoneOf(g, 'l1')).toBe('hand');
    expect(zoneOf(g, 'l0')).toBe('graveyard');
    expect(zoneOf(g, 'l2')).toBe('library');
    g.expect.invariants();
  });

  test('two artifacts among the revealed cards: the player chooses one, the other goes to the graveyard with the rest', () => {
    const g = attack([IDOL_TWO.name, IDOL_FIVE.name, 'Forest', 'Plains']);
    g.passAll();
    g.act(0).accept();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('l1');
    expect(zoneOf(g, 'l1')).toBe('hand');
    expect(zoneOf(g, 'l0')).toBe('graveyard');
    // Not revealed: Forest stays on top of the library.
    expect(g.state.seats[0]?.library[0]).toBe(g.id('l2'));
    g.expect.invariants();
  });

  test('no artifact among them: both go to the graveyard and nothing is asked', () => {
    const g = attack(['Island', 'Plains', IDOL_FIVE.name]);
    g.passAll();
    g.act(0).accept();
    g.expect.pending('priority', 0);
    expect(zoneOf(g, 'l0')).toBe('graveyard');
    expect(zoneOf(g, 'l1')).toBe('graveyard');
    expect(zoneOf(g, 'l2')).toBe('library');
    g.expect.invariants();
  });

  test('"you may": declining reveals nothing and moves nothing', () => {
    const g = attack([IDOL_TWO.name, 'Plains', 'Forest']);
    g.passAll();
    g.act(0).decline();
    expect(zoneOf(g, 'l0')).toBe('library');
    expect(g.state.seats[0]?.graveyard).toHaveLength(0);
    g.expect.invariants();
  });

  test('a library with fewer cards than the damage reveals all of them and loses nothing for it', () => {
    const g = attack([IDOL_TWO.name]);
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards('l0');
    expect(zoneOf(g, 'l0')).toBe('hand');
    expect(g.state.seats[0]?.library).toHaveLength(0);
    expect(g.state.seats[0]?.hasLost).toBe(false);
    g.expect.invariants();
  });

  test('damage to any opponent triggers it: in a four-seat game, hitting seat 3', () => {
    const g = attack(['Island', IDOL_TWO.name, 'Forest'], 4, 3);
    g.expect.life(3, 38);
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards('l1');
    expect(zoneOf(g, 'l1')).toBe('hand');
    g.expect.invariants();
  });
});

describe('Muzzio: look at the top X cards, where X is the greatest mana value among artifacts you control', () => {
  const LIB = [
    'Island',
    SOL,
    'Forest',
    IDOL_TWO.name,
    'Plains',
    'Swamp',
    'Mountain',
    'Island',
  ] as const;
  const activate = (mine: readonly string[], theirs: readonly string[] = [], seats = 2) => {
    const g = board(
      [MUZZIO.name, 'Island', 'Island', 'Island', 'Island', ...mine],
      theirs,
      LIB,
      seats,
    );
    g.act(0).activate(MUZZIO.name, { pay: true });
    g.passAll();
    return g;
  };

  test('X is the greatest mana value: with a mana value 5 artifact, five cards are looked at and an artifact among them may go onto the battlefield', () => {
    const g = activate([IDOL_FIVE.name]);
    g.expect.pending('chooseCards', 0);
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected chooseCards');
    expect(d.looked).toEqual([0, 1, 2, 3, 4].map((i) => g.id(`l${i}`)));
    // Sol Ring (l1) and Idol Two (l3) are the artifacts of the five.
    expect([...d.legal].sort()).toEqual([g.id('l1'), g.id('l3')].sort());
    g.act(0).chooseCards('l3');
    g.expect.zone(IDOL_TWO.name, 'battlefield', { seat: 0 });
    g.expect.pending('arrangeCards', 0);
    // The other four go on the bottom in the order I choose; the cards below the five stay above them.
    g.act(0).arrange({ top: [], other: ['l4', 'l0', 'l2', 'l1'] });
    expect(g.state.seats[0]?.library).toEqual(
      ['l5', 'l6', 'l7', 'l4', 'l0', 'l2', 'l1'].map((l) => g.id(l)),
    );
    g.expect.invariants();
  });

  test('X is the greatest, not the sum: Sol Ring and a mana value 2 artifact look at two cards', () => {
    const g = activate([SOL, IDOL_TWO.name]);
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected chooseCards');
    expect(d.looked).toHaveLength(2);
    // Island and Sol Ring: Sol Ring is the only artifact.
    expect(d.legal).toEqual([g.id('l1')]);
  });

  test('"you may": taking nothing puts all of them on the bottom in the order chosen', () => {
    const g = activate([IDOL_TWO.name]);
    g.act(0).chooseCards();
    g.act(0).arrange({ top: [], other: ['l1', 'l0'] });
    expect(g.state.seats[0]?.library.slice(-2)).toEqual([g.id('l1'), g.id('l0')]);
    expect(g.state.seats[0]?.library).toHaveLength(LIB.length);
    g.expect.invariants();
  });

  test('with no artifact X is 0: nothing is looked at and nothing is asked', () => {
    const g = activate([]);
    g.expect.pending('priority', 0);
    expect(g.state.seats[0]?.library).toHaveLength(LIB.length);
  });

  test('an artifact an opponent controls is not counted, with three and with four seats', () => {
    for (const seats of [3, 4]) {
      const g = activate([IDOL_TWO.name], [IDOL_SEVEN.name], seats);
      const d = g.state.pending;
      if (d?.kind !== 'chooseCards') throw new Error('expected chooseCards');
      expect(d.looked).toHaveLength(2);
    }
  });
});
