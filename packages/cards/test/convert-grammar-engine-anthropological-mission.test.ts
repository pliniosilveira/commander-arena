// Anthropological Mission and Live Long and Prosper (deck support, Elminster): the wording of the REAL cards, read through the grammar only (never a fixture), defined in an engine scenario
// and played through applyAction. Names start with "SYNTHETIC"; the Oracle text is that of the golden corpus.
//
// Anthropological Mission: "Whenever you cast a noncreature spell, put a quest counter on ~. Draw a card. Then discard a card unless ~ has three or more quest counters on it."
// (CR 603.2, 122.1, 121.1, 701.9a, 608.2c; rulings 2026-10-07: the ability resolves before the spell and even if the spell is countered; a Mission that left the battlefield is read as it last
// existed, CR 113.7a, 603.10a.)
// Live Long and Prosper: "This spell can't be countered. / Double your life total. Draw cards equal to the number of cards in your hand. You have no maximum hand size until your next turn."
// (CR 101.2, 119.1, 119.5, 121.1, 402.1, 402.2, 514.1, 500.1, 611.2a; ruling 2026-10-07: a negative life total doubles away from 0.)
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const MISSION = parsed(
  'SYNTHETIC Parsed Anthropological Mission',
  'Enchantment',
  'Whenever you cast a noncreature spell, put a quest counter on ~. Draw a card. Then discard a card unless ~ has three or more quest counters on it.',
  { manaCost: '{2}{U}', colors: ['U'] },
);
const LONG = parsed(
  'SYNTHETIC Parsed Live Long and Prosper',
  'Sorcery',
  "This spell can't be countered.\nDouble your life total. Draw cards equal to the number of cards in your hand. You have no maximum hand size until your next turn.",
  { manaCost: '{5}{W}{U}', colors: ['W', 'U'] },
);

const DISENCHANT = parsed('SYNTHETIC Parsed Disenchant', 'Instant', 'Destroy target enchantment.', {
  manaCost: '{1}{W}',
  colors: ['W'],
});

const FILLER = Array.from({ length: 20 }, () => 'Island');
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const QUEST = 'quest';

describe('the cards are valid and read as the Oracle text says', () => {
  test.each([MISSION, LONG])('$name', (definition) => {
    expect(validateCard(definition)).toEqual([]);
  });

  test('Anthropological Mission: a cast trigger, a counter, a draw, and a discard unless three or more quest counters', () => {
    expect(MISSION.faces[0]?.abilities).toContainEqual({
      kind: 'triggered',
      trigger: expect.objectContaining({ kind: 'castSpell' }),
      effect: {
        kind: 'sequence',
        effects: [
          expect.objectContaining({ kind: 'addCounters', counter: QUEST }),
          expect.objectContaining({ kind: 'draw' }),
          {
            kind: 'conditional',
            condition: {
              kind: 'not',
              term: {
                kind: 'amountIs',
                amount: { kind: 'countersOn', of: { kind: 'this' }, counter: QUEST },
                compare: { cmp: 'atLeast', value: 3 },
              },
            },
            effect: expect.objectContaining({ kind: 'discard' }),
          },
        ],
      },
    });
  });

  test('Live Long and Prosper: no maximum hand size lasts until the controller next turn, not for the game', () => {
    const text = JSON.stringify(LONG.faces[0]?.spell);
    expect(text).toContain('noMaxHandSizeUntilYourNextTurn');
    expect(text).not.toContain('noMaxHandSizeForGame');
  });
});

describe('Anthropological Mission', () => {
  const board = (opts: { counters?: number; seats?: 2 | 3 } = {}) => {
    const b = scenario({ seats: opts.seats ?? 2 })
      .define(MISSION)
      .seat(0)
      .library(...FILLER)
      .hand(BOLT, BEARS, 'Swamp')

      .battlefield('Mountain', 'Mountain', 'Mountain', 'Forest')
      .battlefield(
        MISSION.name,
        opts.counters === undefined ? {} : { counters: { [QUEST]: opts.counters } },
      )
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS);
    if (opts.seats === 3)
      b.seat(2)
        .library(...FILLER)
        .battlefield(BEARS);
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };
  const bolt = (g: ReturnType<typeof board>) =>
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });

  test('the first noncreature spell: a quest counter, a card drawn, and a card discarded (one counter is fewer than three)', () => {
    const g = board();
    bolt(g);
    // The ability is on the stack above the Bolt (CR 603.3).
    g.passAll();
    g.expect.counters(MISSION.name, { [QUEST]: 1 });
    g.expect.handSize(0, 3);
    // Bears, Swamp, one drawn card: the controller discards one of them.
    expect(g.state.pending?.kind).toBe('chooseCards');
    g.act(0).chooseCards('Swamp');
    g.expect.handSize(0, 2);
    g.expect.zone('Swamp', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('the trigger resolves before the spell that caused it: the Bolt is still on the stack while the counter is added', () => {
    const g = board();
    bolt(g);
    g.expect.stack([`${MISSION.name} (ability)`, BOLT]);
  });

  test('with two quest counters already, the third means no discard', () => {
    const g = board({ counters: 2 });
    bolt(g);
    g.passAll();
    g.expect.counters(MISSION.name, { [QUEST]: 3 });
    // Hand: Bears, Swamp and the card drawn; nothing is discarded.
    g.expect.handSize(0, 3);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.invariants();
  });

  test('with three or more counters it keeps counting and never discards', () => {
    const g = board({ counters: 5 });
    bolt(g);
    g.passAll();
    g.expect.counters(MISSION.name, { [QUEST]: 6 });
    g.expect.handSize(0, 3);
  });

  test('a creature spell does not trigger it', () => {
    const g = board();
    g.act(0).cast(BEARS, { pay: true });
    g.expect.stack([BEARS]);
    g.passAll();
    g.expect.counters(MISSION.name, {});
  });

  test('it resolves even if the spell that caused it is countered (ruling 2026-10-07)', () => {
    const g = scenario()
      .define(MISSION)
      .seat(0)
      .library(...FILLER)
      .hand(BOLT, BEARS)
      .battlefield('Mountain')
      .battlefield(MISSION.name, { counters: { [QUEST]: 2 } })
      .seat(1)
      .library(...FILLER)
      .hand('Counterspell')
      .battlefield('Island', 'Island')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast('Counterspell', { targets: [BOLT], pay: true });
    g.passAll();
    g.expect.zone(BOLT, 'graveyard', { seat: 0 });
    g.expect.counters(MISSION.name, { [QUEST]: 3 });
    g.expect.handSize(0, 2);
  });

  test("an opponent's noncreature spell does not trigger it, in a three-seat game too", () => {
    const g = scenario({ seats: 3 })
      .define(MISSION)
      .seat(0)
      .library(...FILLER)
      .battlefield(MISSION.name)
      .seat(1)
      .library(...FILLER)
      .hand(BOLT)
      .battlefield('Mountain')
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.counters(MISSION.name, {});
    g.expect.handSize(0, 0);
  });

  test('in a three-seat game the controller still counts and draws for their own spell', () => {
    const g = board({ seats: 3 });
    g.act(0).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.counters(MISSION.name, { [QUEST]: 1 });
    g.expect.handSize(0, 3);
  });

  test('a second Mission counts its own counters: each one discards on its own count', () => {
    const g = scenario()
      .define(MISSION)
      .seat(0)
      .library(...FILLER)
      .hand(BOLT)
      .battlefield('Mountain')
      .battlefield(MISSION.name, { counters: { [QUEST]: 2 } })
      .battlefield(MISSION.name)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    // Two triggers, one for each Mission; the controller orders them.
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    // The two cards drawn are both Islands, so the one discard is made for the controller: two drawn, one discarded.
    g.expect.counters({ name: MISSION.name, nth: 0 }, { [QUEST]: 3 });
    g.expect.counters({ name: MISSION.name, nth: 1 }, { [QUEST]: 1 });
    g.expect.handSize(0, 1);
    g.expect.zone('Island', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test.each([
    [2, true],
    [3, false],
  ])(
    'if the enchantment left the battlefield in response, its last-known %i counters decide the discard (ruling 2026-10-07): discards %s',
    (counters, discards) => {
      const g = scenario()
        .define(MISSION)
        .define(DISENCHANT)
        .seat(0)
        .library(...FILLER)
        .hand(BOLT, BEARS)
        .battlefield('Mountain')
        .battlefield(MISSION.name, { counters: { [QUEST]: counters } })
        .seat(1)
        .library(...FILLER)
        .hand(DISENCHANT.name)
        .battlefield('Plains', 'Plains')
        .at('precombatMain', { active: 0, turn: 1 })
        .build();
      g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
      g.act(0).pass();
      g.act(1).cast(DISENCHANT.name, { targets: [MISSION.name], pay: true });
      g.passAll();
      g.expect.zone(MISSION.name, 'graveyard', { seat: 0 });
      // The ability still resolved: a card was drawn, and no counter could be put on the gone enchantment.
      expect(g.state.pending?.kind === 'chooseCards').toBe(discards);
      if (discards) g.act(0).chooseCards(BEARS);
      g.expect.handSize(0, discards ? 1 : 2);
    },
  );
});

describe('Live Long and Prosper', () => {
  const LANDS = ['Island', 'Island', 'Island', 'Island', 'Island', 'Plains', 'Plains', 'Plains'];
  const board = (life: number, hand: readonly string[] = [], seats: 2 | 3 = 2) => {
    const b = scenario({ seats })
      .define(LONG)
      .seat(0)
      .life(life)
      .library(...FILLER)
      .hand(LONG.name, ...hand)
      .battlefield(...LANDS)
      .seat(1)
      .library(...FILLER)
      .hand('Counterspell')
      .battlefield('Island', 'Island');
    if (seats === 3) b.seat(2).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test('doubles the life total, draws as many cards as are in hand, and the cleanup step discards nothing', () => {
    const g = board(15, [BEARS, BEARS]);
    g.act(0).cast(LONG.name, { pay: true });
    g.passAll();
    g.expect.life(0, 30);
    // Two Bears in hand when the draw is worked out: two cards drawn.
    g.expect.handSize(0, 4);
    g.advanceTo('end', { attack: false });
    g.passAll();
    g.expect.noEvent({ kind: 'discarded' });
    g.expect.handSize(0, 4);
    g.expect.step('upkeep', { active: 1, turn: 2 });
    g.expect.invariants();
  });

  test('a big hand stays whole through the cleanup step of that turn', () => {
    const g = board(
      20,
      Array.from({ length: 6 }, () => BEARS),
    );
    g.act(0).cast(LONG.name, { pay: true });
    g.passAll();
    // Six cards in hand, six drawn: twelve, over the usual seven.
    g.expect.handSize(0, 12);
    g.advanceTo('end', { attack: false });
    g.passAll();
    g.expect.noEvent({ kind: 'discarded' });
    g.expect.handSize(0, 12);
  });

  test('the effect lasts until the next turn of the controller: the opponent turn passes, and then it ends', () => {
    const g = board(
      20,
      Array.from({ length: 6 }, () => BEARS),
    );
    g.act(0).cast(LONG.name, { pay: true });
    g.passAll();
    expect(g.state.continuousEffects.some((e) => e.change.kind === 'playerNoMaxHandSize')).toBe(
      true,
    );
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 1, turn: 2 });
    expect(g.state.continuousEffects.some((e) => e.change.kind === 'playerNoMaxHandSize')).toBe(
      true,
    );
    g.expect.handSize(0, 12);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0, turn: 3 });
    expect(g.state.continuousEffects.some((e) => e.change.kind === 'playerNoMaxHandSize')).toBe(
      false,
    );
  });

  test('after it ends the usual maximum is back: the cleanup step of the controller discards down to seven', () => {
    const g = board(
      20,
      Array.from({ length: 6 }, () => BEARS),
    );
    g.act(0).cast(LONG.name, { pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0, turn: 3 });
    g.advanceTo('end', { attack: false });
    g.passAll();
    g.expect.pending('discard', 0);
  });

  test("it can't be countered: a Counterspell does nothing to it", () => {
    const g = board(15);
    g.act(0).cast(LONG.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast('Counterspell', { targets: [LONG.name], pay: true });
    g.passAll();
    g.expect.life(0, 30);
  });

  test('it affects only its controller, in a three-seat game too', () => {
    const g = board(10, [BEARS], 3);
    g.act(0).cast(LONG.name, { pay: true });
    g.passAll();
    g.expect.life(0, 20);
    g.expect.life(1, 40);
    g.expect.life(2, 40);
    expect(
      g.state.continuousEffects.filter((e) => e.change.kind === 'playerNoMaxHandSize'),
    ).toEqual([expect.objectContaining({ players: [0] })]);
  });
});
