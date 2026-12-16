// Enhanced Evolution deck (issue 198), group G1b: Mindleecher and Auspicious Starrix, read from their REAL Oracle text (the golden corpus) through the grammar with no override and
// played with the scenario DSL at three seats. Pins: CR 702.140c and 702.140d (Mutate: the merge, and "whenever this creature mutates"), CR 730.2 (the times a merged permanent has
// mutated), CR 701.13 (exile), CR 406.3 (a card exiled face down may be looked at only by who the effect allows), CR 601.2 and 305.1 (casting and playing from exile as from the hand),
// CR 110.2a (a permanent put onto the battlefield enters under the control of the player who puts it there), CR 107.3c (X is what the card says). Rule text could be checked in the
// repository's CR file for 702.140 and 730.2 only.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const MINDLEECHER = real('Mindleecher');
const STARRIX = real('Auspicious Starrix');
const LEECHER = MINDLEECHER.name;
const STARRIX_NAME = STARRIX.name;
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';

type Built = ReturnType<ReturnType<typeof scenario>['build']>;

/** Casts the card from the hand for its mutate cost onto `target`, puts it over it and resolves the spell; the trigger is then on the stack. */
function mutate(g: Built, card: string, target: string | { name: string; zone: 'battlefield' }) {
  g.act(0).cast(
    { name: card, zone: 'hand', nth: 0 },
    { alternative: 'mutate', targets: [target], pay: true },
  );
  g.passAll();
  g.act(0).chooseOption('over');
}

const exiled = (name: string, seat: number) => ({ name, zone: 'exile', seat }) as const;

describe('the cards are valid', () => {
  test.each([MINDLEECHER, STARRIX])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe("Mindleecher: exile the top card of each opponent's library face down; you may look at and play those cards", () => {
  const table = () =>
    scenario({ seats: 3 })
      .define(MINDLEECHER)
      .seat(0)
      .hand(LEECHER, LEECHER, 'Murder')
      .battlefield('Swamp', { count: 12 })
      .battlefield('Mountain', { count: 12 })
      .battlefield(BEARS, { label: 'bears' })
      .library('Plains', 'Plains', 'Plains')
      .seat(1)
      .library(BOLT, 'Swamp', 'Swamp')
      .seat(2)
      .library('Forest', 'Serra Angel', 'Forest')
      .build();

  test('the trigger exiles the top card of each of the two opponents, face down, and only the controller looks', () => {
    const g = table();
    mutate(g, LEECHER, 'bears');
    g.passAll();
    g.expect.zone(BOLT, 'exile', { seat: 1 });
    g.expect.zone('Forest', 'exile', { seat: 2 });
    expect(g.state.seats[0]?.library).toHaveLength(3);
    expect(g.state.seats[1]?.library).toHaveLength(2);
    expect(g.state.seats[2]?.library).toHaveLength(2);
    expect(g.state.objects[g.id(exiled(BOLT, 1))]?.exiledFaceDown).toBe(true);
    expect(g.state.objects[g.id(exiled(BOLT, 1))]?.lookers).toEqual([0]);
    expect(g.state.objects[g.id(exiled('Forest', 2))]?.lookers).toEqual([0]);
    g.expect.invariants();
  });

  test("an opponent's card can be cast by its exiler, paying its cost, and a land can be played, while it stays exiled", () => {
    const g = table();
    mutate(g, LEECHER, 'bears');
    g.passAll();
    g.expect.legal(0, { cast: exiled(BOLT, 1) });
    g.expect.legal(0, { playLand: exiled('Forest', 2) });
    g.act(0).cast(exiled(BOLT, 1), { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 37);
    g.act(0).playLand(exiled('Forest', 2));
    g.expect.zone('Forest', 'battlefield', { seat: 0 });
  });

  test('no other player may play them', () => {
    const g = table();
    mutate(g, LEECHER, 'bears');
    g.passAll();
    g.expect.illegal(1, { cast: exiled(BOLT, 1) });
    g.expect.illegal(2, { playLand: exiled('Forest', 2) });
  });

  test('the permission stays when the creature leaves the battlefield (ruling of 2020-04-17)', () => {
    const g = table();
    mutate(g, LEECHER, 'bears');
    g.passAll();
    g.act(0).cast('Murder', { targets: [{ name: LEECHER, zone: 'battlefield' }], pay: true });
    g.passAll();
    // The merged permanent's cards go to the graveyard together, and their owner orders them (CR 730.3, 730.3a).
    g.act(0).chooseOption(LEECHER);
    g.expect.zone(LEECHER, 'graveyard', { seat: 0 });
    g.expect.legal(0, { cast: exiled(BOLT, 1) });
    g.expect.legal(0, { playLand: exiled('Forest', 2) });
  });

  test('a creature that was cast, not mutated, does nothing', () => {
    const g = table();
    g.act(0).cast({ name: LEECHER, zone: 'hand', nth: 0 }, { pay: true });
    g.passAll();
    expect(g.state.seats[1]?.library).toHaveLength(3);
    expect(g.state.seats[2]?.library).toHaveLength(3);
  });
});

describe('Auspicious Starrix: exile cards until X permanent cards, X the times it has mutated, and put them onto the battlefield', () => {
  const table = (top: readonly string[]) =>
    scenario({ seats: 3 })
      .define(STARRIX)
      .seat(0)
      .hand(STARRIX_NAME, STARRIX_NAME)
      .battlefield('Forest', { count: 12 })
      .battlefield(BEARS, { label: 'bears' })
      .library(...top)
      .seat(1)
      .library('Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains')
      .build();

  test('the first mutation: one permanent card enters under the controller; the spell before it stays exiled', () => {
    const g = table([BOLT, 'Llanowar Elves', 'Serra Angel']);
    mutate(g, STARRIX_NAME, 'bears');
    g.passAll();
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    g.expect.zone('Llanowar Elves', 'battlefield', { seat: 0 });
    g.expect.zone('Serra Angel', 'library', { seat: 0 });
    expect(g.state.seats[1]?.library).toHaveLength(2);
    expect(g.state.seats[2]?.library).toHaveLength(2);
    g.expect.invariants();
  });

  test('a land enters even though it is no land play (ruling of 2020-04-17)', () => {
    const g = table(['Plains', 'Serra Angel']);
    mutate(g, STARRIX_NAME, 'bears');
    g.passAll();
    g.expect.zone('Plains', 'battlefield', { seat: 0 });
    expect(g.state.seats[0]?.landsPlayedThisTurn).toBe(0);
  });

  test('fewer than X permanent cards: the whole library is exiled and the permanent cards in it enter', () => {
    const g = table(['Plains']);
    mutate(g, STARRIX_NAME, 'bears');
    g.passAll();
    mutate(g, STARRIX_NAME, { name: STARRIX_NAME, zone: 'battlefield' });
    g.passAll();
    g.expect.zone('Plains', 'battlefield', { seat: 0 });
    expect(g.state.seats[0]?.library).toHaveLength(0);
    g.expect.invariants();
  });

  test('a card that is not a permanent card stays exiled when the library runs out', () => {
    const g = table([BOLT, 'Counterspell']);
    mutate(g, STARRIX_NAME, 'bears');
    g.passAll();
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    g.expect.zone('Counterspell', 'exile', { seat: 0 });
    expect(g.state.seats[0]?.library).toHaveLength(0);
  });
});
