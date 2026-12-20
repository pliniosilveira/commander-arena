// The Tinybones deck (issue 1139), the hand-size group: conditions and amounts on the number of cards in a hand (CR 402.1). Guul Draz Specter, Davriel, Rogue Shadowmage, Quest for the
// Nihil Stone and Roiling Vortex are the REAL cards of the golden corpus, read through the grammar only. Tinybones, Trinket Thief and Bandit's Talent stay unsupported for lines of another
// group, so their hand-size lines are played on SYNTHETIC cards made of the real card with only that line. Scenarios run with two and three seats.
import { readFileSync } from 'node:fs';
import { type CardDefinition, type SeatId, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { read } from './parser-p5-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function golden(name: string): GoldenCard {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return card;
}

/** The card imported through the grammar only; it must read as supported and validate. */
function supported(card: GoldenCard): CardDefinition {
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, card.name).toEqual([]);
  expect(imported.support.status, card.name).toBe('supported');
  expect(validateCard(imported.definition), card.name).toEqual([]);
  return imported.definition;
}

const real = (name: string) => supported(golden(name));

/** SYNTHETIC: the real card with one line of its Oracle text, under another name and type line. */
function synthetic(from: string, name: string, typeLine: string, oracleText: string) {
  const card = golden(from);
  return supported({
    ...card,
    oracleId: null,
    name,
    layout: 'normal',
    source: 'SYNTHETIC',
    faces: [{ ...(card.faces[0] as GoldenCard['faces'][number]), name, typeLine, oracleText }],
  });
}

const SPECTER = real('Guul Draz Specter');
const DAVRIEL = real('Davriel, Rogue Shadowmage');
const QUEST = real('Quest for the Nihil Stone');
const VORTEX = real('Roiling Vortex');
const TINYBONES = synthetic(
  'Tinybones, Trinket Thief',
  'SYNTHETIC Tinybones Activation',
  'Legendary Creature — Skeleton Rogue',
  '{4}{B}{B}: Each opponent with no cards in hand loses 10 life.',
);
const BANDIT = synthetic(
  "Bandit's Talent",
  'SYNTHETIC Bandit Level Three',
  'Enchantment',
  'At the beginning of your draw step, draw an additional card for each opponent who has one or fewer cards in hand.',
);

const LIBRARY = Array.from({ length: 10 }, () => 'Swamp');
const SWAMPS = (n: number) => Array.from({ length: n }, () => 'Swamp');

/** A board whose next upkeep is `active`'s: the end step of the seat before it, then the advance (each seat's hand of `hands[seat]` Forests). */
function upkeepOf(
  card: CardDefinition,
  seats: 2 | 3,
  active: SeatId,
  hands: Readonly<Record<number, number>>,
  options: { readonly counters?: Readonly<Record<string, number>> } = {},
) {
  const b = scenario({ seats }).define(card);
  for (let s = 0; s < seats; s += 1) {
    b.seat(s as SeatId)
      .life(20)
      .library(...LIBRARY);
    const count = hands[s] ?? 0;
    if (count > 0) b.hand('Forest', { count });
    if (s === 0) b.battlefield(card.name, options);
  }
  const before = ((active + seats - 1) % seats) as SeatId;
  const g = b.at('end', { active: before, turn: 3 }).build();
  g.advanceTo('upkeep', { turn: 'next' });
  return g;
}

describe('the lines read', () => {
  test('the static, intervening "if", damage, player and amount readings', () => {
    const json = (card: CardDefinition) => JSON.stringify(card.faces[0]);
    expect(json(SPECTER)).toContain(
      '"condition":{"kind":"opponentCardsInHand","compare":{"cmp":"atMost","value":0}}',
    );
    expect(json(DAVRIEL)).toContain(
      '"effect":{"kind":"dealDamage","amount":2,"to":{"kind":"triggerPlayer"}},"interveningIf":{"kind":"triggerPlayerStat","stat":"cardsInHand","compare":{"cmp":"atMost","value":1}}',
    );
    expect(json(QUEST)).toContain(
      '"interveningIf":{"kind":"and","terms":[{"kind":"triggerPlayerStat","stat":"cardsInHand","compare":{"cmp":"atMost","value":0}},{"kind":"amountIs","amount":{"kind":"countersOn","of":{"kind":"this"},"counter":"quest"},"compare":{"cmp":"atLeast","value":2}}]}',
    );
    expect(json(VORTEX)).toContain(
      '"effect":{"kind":"dealDamage","amount":1,"to":{"kind":"triggerPlayer"}}',
    );
    const empty =
      '{"kind":"playersWithCardsInHand","of":{"kind":"eachOpponent"},"compare":{"cmp":"atMost","value":0}}';
    expect(json(TINYBONES)).toContain(`"kind":"loseLife","player":${empty},"amount":10`);
    expect(json(BANDIT)).toContain(
      '"count":{"kind":"playerCount","of":{"kind":"playersWithCardsInHand","of":{"kind":"eachOpponent"},"compare":{"cmp":"atMost","value":1}}}',
    );
  });

  test('the neighbouring wordings stay unread (honesty)', () => {
    const lines: readonly [string, 'creature' | 'enchantment'][] = [
      ['This creature gets +3/+3 as long as an opponent has no cards in their hand.', 'creature'],
      ['This creature gets +3/+3 as long as each opponent has no cards in hand.', 'creature'],
      [
        'This creature gets +3/+3 as long as an opponent has one or more cards in hand.',
        'creature',
      ],
      ['{4}{B}{B}: Each opponent with no cards in their hand loses 10 life.', 'creature'],
      ['{4}{B}{B}: Target opponent with no cards in hand loses 10 life.', 'creature'],
      ['{4}{B}{B}: Each opponent with two cards in hand loses 10 life.', 'creature'],
      [
        'At the beginning of your draw step, draw an additional card for each player who has one or fewer cards in hand.',
        'enchantment',
      ],
      [
        'At the beginning of your upkeep, choose two target creatures. This enchantment deals 2 damage to them and you.',
        'enchantment',
      ],
    ];
    for (const [line, type] of lines) {
      expect(read(line, type).unparsed.length, line).toBeGreaterThan(0);
    }
  });
});

describe('Guul Draz Specter: +3/+3 as long as an opponent has no cards in hand (CR 402.1, 611.3a)', () => {
  const board = (hands: readonly number[]) => {
    const b = scenario({ seats: hands.length + 1 })
      .define(SPECTER)
      .seat(0)
      .battlefield(SPECTER.name)
      .hand('Forest');
    hands.forEach((n, i) => {
      b.seat((i + 1) as SeatId);
      if (n > 0) b.hand('Forest', { count: n });
    });
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test('an opponent with cards: 2/2; with none: 5/5; the controller’s own hand never counts', () => {
    board([1]).expect.pt(SPECTER.name, 2, 2);
    board([0]).expect.pt(SPECTER.name, 5, 5);
  });

  test('3 seats: one opponent of two with an empty hand is enough', () => {
    board([3, 0]).expect.pt(SPECTER.name, 5, 5);
    board([3, 1]).expect.pt(SPECTER.name, 2, 2);
  });

  test('a player who has lost the game is no opponent of it (CR 800.4a)', () => {
    const g = board([2, 0]);
    // A player concedes on their own priority.
    while (g.deciding !== 2) g.pass();
    g.act(2).concede();
    g.expect.hasLost(2, true);
    g.expect.pt(SPECTER.name, 2, 2);
  });
});

describe('Davriel, Rogue Shadowmage: 2 damage at the upkeep of an opponent with one or fewer cards (CR 603.4)', () => {
  test('one card: 2 damage to that opponent', () => {
    const g = upkeepOf(DAVRIEL, 2, 1, { 1: 1 }, { counters: { loyalty: 3 } });
    g.passAll();
    g.expect.life(1, 18);
    g.expect.life(0, 20);
    g.expect.invariants();
  });

  test('two cards: it does not trigger (CR 603.4)', () => {
    const g = upkeepOf(DAVRIEL, 2, 1, { 1: 2 }, { counters: { loyalty: 3 } });
    expect(g.state.stack).toEqual([]);
  });

  test('the controller’s own upkeep: no trigger, whatever the hand', () => {
    const g = upkeepOf(DAVRIEL, 2, 0, { 0: 0 }, { counters: { loyalty: 3 } });
    expect(g.state.stack).toEqual([]);
  });

  test('3 seats: only the active opponent is dealt damage', () => {
    const g = upkeepOf(DAVRIEL, 3, 2, { 1: 0, 2: 0 }, { counters: { loyalty: 3 } });
    g.passAll();
    g.expect.life(2, 18);
    g.expect.life(1, 20);
    g.expect.life(0, 20);
  });
});

describe('Quest for the Nihil Stone: an empty hand and two quest counters, then 5 life (CR 603.4)', () => {
  test('both hold: the controller may have that player lose 5 life', () => {
    const g = upkeepOf(QUEST, 2, 1, {}, { counters: { quest: 2 } });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.life(1, 15);
    g.expect.life(0, 20);
    g.expect.invariants();
  });

  test('declined: no life is lost', () => {
    const g = upkeepOf(QUEST, 2, 1, {}, { counters: { quest: 2 } });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.life(1, 20);
  });

  test('one quest counter, or a card in hand: it does not trigger', () => {
    expect(upkeepOf(QUEST, 2, 1, {}, { counters: { quest: 1 } }).state.stack).toEqual([]);
    expect(upkeepOf(QUEST, 2, 1, { 1: 1 }, { counters: { quest: 2 } }).state.stack).toEqual([]);
  });

  test('3 seats: the upkeep of the third seat, with the second seat’s hand empty too, reads the third seat', () => {
    const g = upkeepOf(QUEST, 3, 2, {}, { counters: { quest: 3 } });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.life(2, 15);
    g.expect.life(1, 20);
  });
});

describe('Roiling Vortex: 1 damage to each player at their upkeep ("them", CR 102.1)', () => {
  test('the active player is dealt the damage, on the controller’s turn and on another’s', () => {
    const mine = upkeepOf(VORTEX, 3, 0, {});
    mine.passAll();
    mine.expect.life(0, 19);
    mine.expect.life(1, 20);
    const theirs = upkeepOf(VORTEX, 3, 2, {});
    theirs.passAll();
    theirs.expect.life(2, 19);
    theirs.expect.life(0, 20);
    theirs.expect.life(1, 20);
  });
});

describe('Tinybones, Trinket Thief (SYNTHETIC, the activated line): each opponent with no cards in hand loses 10 life', () => {
  const board = (hands: readonly number[]) => {
    const b = scenario({ seats: hands.length + 1 })
      .define(TINYBONES)
      .seat(0)
      .battlefield(TINYBONES.name, ...SWAMPS(6))
      .life(20);
    hands.forEach((n, i) => {
      b.seat((i + 1) as SeatId).life(20);
      if (n > 0) b.hand('Forest', { count: n });
    });
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test('3 seats: the opponent with an empty hand loses 10, the one with a card does not, nor the controller', () => {
    const g = board([0, 1]);
    g.act(0).activate(TINYBONES.name, { pay: true });
    g.passAll();
    g.expect.life(1, 10);
    g.expect.life(2, 20);
    g.expect.life(0, 20);
    g.expect.invariants();
  });

  test('the hands are read as it resolves (Scryfall ruling 2020-06-23)', () => {
    const g = board([0, 0]);
    g.act(0).activate(TINYBONES.name, { pay: true });
    g.passAll();
    g.expect.life(1, 10);
    g.expect.life(2, 10);
  });
});

describe("Bandit's Talent level 3 (SYNTHETIC, the one line): an additional card for each opponent with one or fewer cards", () => {
  const board = (hands: readonly number[]) => {
    const b = scenario({ seats: hands.length + 1 })
      .define(BANDIT)
      .seat(0)
      .battlefield(BANDIT.name)
      .library(...LIBRARY);
    hands.forEach((n, i) => {
      b.seat((i + 1) as SeatId).library(...LIBRARY);
      if (n > 0) b.hand('Forest', { count: n });
    });
    const g = b.at('upkeep', { active: 0, turn: 3 }).build();
    g.advanceTo('draw');
    return g;
  };

  test('3 seats: one opponent at one card, one at two: one additional card', () => {
    const g = board([1, 2]);
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.invariants();
  });

  test('both opponents at one or fewer: two additional cards; none: no trigger effect', () => {
    const both = board([0, 1]);
    both.passAll();
    both.expect.handSize(0, 3);
    const none = board([2, 5]);
    none.passAll();
    none.expect.handSize(0, 1);
  });
});
