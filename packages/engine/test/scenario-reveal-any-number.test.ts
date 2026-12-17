// "When this creature enters, you may reveal X black cards in your hand. If you do, target creature gets -X/-X until end of turn." (`handCards.anyNumber`, Nightshade Assassin). Pins: CR 701.20a
// and 701.20b (the cards are shown to every player and stay in the hand), CR 608.2d (the player chooses how many, as the effect resolves), CR 608.2b (a target that became illegal: the ability
// does not resolve, so nothing is revealed), CR 608.2c ("if you do": at least one card was named), CR 107.3 (X is the number named). The card is SYNTHETIC (synthetic-reveal-any.ts); played with
// three players, the cards revealed are chosen by the controller only.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const ASSASSIN = 'SYNTHETIC Reveal Assassin';
const RATS = 'Typhoid Rats';
const YARGLE = 'Yargle, Glutton of Urborg';
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const FILLER = Array.from({ length: 10 }, () => 'Forest');

/** Seat 0 holds the Assassin, `hand` and four Swamps; seat 1 controls the Angel (4/4), seat 2 the Bears (2/2), and the trigger waits for its target. */
function game(...hand: readonly string[]): ScenarioGame {
  const g = scenario({ seats: 3 })
    .define(syntheticCard(ASSASSIN))
    .seat(0)
    .hand(ASSASSIN, ...hand)
    .battlefield('Swamp', { count: 4 })
    .library(...FILLER)
    .seat(1)
    .battlefield(ANGEL, 'Mountain')
    .hand(BOLT)
    .library(...FILLER)
    .seat(2)
    .battlefield(BEARS)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast(ASSASSIN, { pay: true });
  g.passAll();
  return g;
}

describe('the synthetic card', () => {
  test('is valid', () => {
    expect(validateCard(syntheticCard(ASSASSIN))).toEqual([]);
  });
});

describe('reveal any number of cards (CR 701.20a, 608.2d)', () => {
  test('the target is chosen first; the question for the cards comes as the ability resolves', () => {
    const g = game(RATS, YARGLE);
    expect(g.state.pending?.kind).toBe('targets');
    g.act(0).chooseTargets(BEARS);
    expect(g.events.some((e) => e.kind === 'cardsRevealed')).toBe(false);
    g.passAll();
    expect(g.state.pending?.kind).toBe('chooseCards');
  });

  test('only the black cards of the hand can be named, none to all', () => {
    const g = game(RATS, YARGLE, BOLT, 'Swamp');
    g.act(0).chooseTargets(BEARS);
    g.passAll();
    const pending = g.state.pending;
    expect(pending?.kind).toBe('chooseCards');
    if (pending?.kind === 'chooseCards') {
      expect(pending.seat).toBe(0);
      expect(pending.purpose).toBe('handChoice');
      expect(pending.legal.map((id) => g.state.objects[id]?.card)).toHaveLength(2);
      expect(pending.legal).not.toContain(g.id({ name: BOLT, seat: 0 }));
      expect(pending.min).toBe(0);
      expect(pending.max).toBe(2);
      expect(pending.reveal).toBe(true);
    }
  });

  test('two cards revealed: X is 2 and a 2/2 dies; the cards stay in the hand and everyone sees them', () => {
    const g = game(RATS, YARGLE);
    g.act(0).chooseTargets(BEARS);
    g.passAll();
    g.act(0).chooseCards(RATS, YARGLE);
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.zone(RATS, 'hand', { seat: 0 });
    g.expect.zone(YARGLE, 'hand', { seat: 0 });
    expect(
      g.events.some((e) => e.kind === 'cardsRevealed' && e.from === 'hand' && e.cards.length === 2),
    ).toBe(true);
    g.expect.invariants();
  });

  test('one card revealed: X is 1, so the same creature only shrinks until end of turn', () => {
    const g = game(RATS, YARGLE);
    g.act(0).chooseTargets(ANGEL);
    g.passAll();
    g.act(0).chooseCards(RATS);
    g.expect.pt(ANGEL, 3, 3);
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt(ANGEL, 4, 4);
  });

  test('none revealed: "if you do" is false and nothing is shown', () => {
    const g = game(RATS, YARGLE);
    g.act(0).chooseTargets(BEARS);
    g.passAll();
    g.act(0).chooseCards();
    g.expect.pt(BEARS, 2, 2);
    expect(g.events.some((e) => e.kind === 'cardsRevealed')).toBe(false);
    g.expect.invariants();
  });

  test('a hand with no black card is never asked', () => {
    const g = game(BOLT, 'Swamp');
    g.act(0).chooseTargets(BEARS);
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.pt(BEARS, 2, 2);
  });

  test('a target that became illegal: the ability does not resolve and no card is revealed', () => {
    const g = game(RATS);
    g.act(0).chooseTargets(BEARS);
    // Seat 1 kills the Bears in response, with the trigger still on the stack.
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.events.some((e) => e.kind === 'cardsRevealed')).toBe(false);
    g.expect.zone(RATS, 'hand', { seat: 0 });
    g.expect.invariants();
  });
});
