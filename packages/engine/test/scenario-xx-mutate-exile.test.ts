// Two "whenever this creature mutates" abilities that read the cards of a library (Enhanced Evolution deck, issue 198, group G1b), at three seats with SYNTHETIC cards
// (src/cards/fixtures/synthetic-mutate.ts):
//  - "Exile cards from the top of your library until you exile X permanent cards, where X is the number of times this creature has mutated. Put those permanent cards onto the battlefield."
//    (`exileUntilFound` with `count`, `onlyFound`, then `moveToZone` of `moved`; CR 701.13, 107.3c, 608.2c, 110.2a, 702.140d).
//  - "Exile the top card of each opponent's library face down. You may look at and play those cards for as long as they remain exiled." (`exileTop` of `eachOpponent`, `faceDown`, then
//    `mayPlay` of `moved` with `lookAt`; CR 406.3, 601.2, 305.1, 101.4, 702.140d).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const DIGGER = 'SYNTHETIC Mutate Digger';
const THIEF = 'SYNTHETIC Mutate Thief';
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
/** A card of an opponent's library that is now in exile. */
const exiled = (name: string, seat: number) => ({ name, zone: 'exile', seat }) as const;

type Built = ReturnType<ReturnType<typeof scenario>['build']>;

/** Casts the card for its mutate cost onto `target` and resolves the spell, putting it over the target; the trigger is then on the stack. */
function mutateOnto(g: Built, card: string, target: string): void {
  g.act(0).cast(
    { name: card, zone: 'hand', nth: 0 },
    {
      alternative: 'mutate',
      targets: [target === card ? { name: card, zone: 'battlefield' } : target],
      pay: true,
    },
  );
  g.passAll();
  g.act(0).chooseOption('over');
}

const onBattlefield = (g: Built, name: string, seat: number): number =>
  g.find({ name, zone: 'battlefield', seat }).length;

describe('the cards are valid', () => {
  test.each([DIGGER, THIEF])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

describe('exile cards until you exile X permanent cards, where X is the number of times it has mutated', () => {
  const table = (top: readonly string[], cards = DIGGER) =>
    scenario({ seats: 3 })
      .seat(0)
      .hand(cards, cards)
      .battlefield('Forest', { count: 12 })
      .battlefield(BEARS, { label: 'bears' })
      .library(...top)
      .seat(1)
      .library('Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains')
      .build();

  test('the first mutation exiles until one permanent card; the instant before it stays exiled and the card found enters', () => {
    const g = table([BOLT, 'Llanowar Elves', 'Serra Angel']);
    mutateOnto(g, DIGGER, 'bears');
    g.passAll();
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    g.expect.zone('Llanowar Elves', 'battlefield', { seat: 0 });
    // The card after the one found was not touched.
    g.expect.zone('Serra Angel', 'library', { seat: 0 });
    g.expect.invariants();
  });

  test('only the cards found enter: the other cards exiled stay in exile', () => {
    const g = table([BOLT, 'Counterspell', 'Llanowar Elves']);
    mutateOnto(g, DIGGER, 'bears');
    g.passAll();
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    g.expect.zone('Counterspell', 'exile', { seat: 0 });
    g.expect.zone('Llanowar Elves', 'battlefield', { seat: 0 });
  });

  test('a land card is a permanent card, and entering this way is no land play', () => {
    const g = table(['Plains', 'Serra Angel']);
    mutateOnto(g, DIGGER, 'bears');
    g.passAll();
    g.expect.zone('Plains', 'battlefield', { seat: 0 });
    g.expect.zone('Serra Angel', 'library', { seat: 0 });
  });

  test("the opponents' libraries are not touched", () => {
    const g = table(['Llanowar Elves']);
    mutateOnto(g, DIGGER, 'bears');
    g.passAll();
    expect(g.state.seats[1]?.library).toHaveLength(2);
    expect(g.state.seats[2]?.library).toHaveLength(2);
  });

  test('a library with no permanent card is exiled to its end and nothing enters', () => {
    const g = table([BOLT, 'Counterspell']);
    mutateOnto(g, DIGGER, 'bears');
    g.passAll();
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    g.expect.zone('Counterspell', 'exile', { seat: 0 });
    expect(g.state.seats[0]?.library).toHaveLength(0);
    g.expect.invariants();
  });

  test('a second mutation counts two for each of the two triggers: four cards, and fewer than X is not an error', () => {
    const g = table([
      'Plains',
      ...Array.from({ length: 5 }, () => 'Llanowar Elves'),
      ...Array.from({ length: 3 }, () => 'Plains'),
    ]);
    mutateOnto(g, DIGGER, 'bears');
    g.passAll();
    // X = 1: the first Plains.
    expect(onBattlefield(g, 'Plains', 0)).toBe(1);
    mutateOnto(g, DIGGER, DIGGER);
    g.passAll();
    // Two triggers (the merged permanent has the ability of each card), each X = 2: 5 + 3 cards left; 2 + 2 more enter.
    expect(onBattlefield(g, 'Llanowar Elves', 0) + onBattlefield(g, 'Plains', 0)).toBe(5);
    expect(g.state.seats[0]?.library).toHaveLength(8 - 4);
    g.expect.invariants();
  });

  test('X is read as the effect resolves: with fewer cards than X it takes what there is', () => {
    const g = table(['Plains', 'Plains']);
    mutateOnto(g, DIGGER, 'bears');
    g.passAll();
    mutateOnto(g, DIGGER, DIGGER);
    g.passAll();
    // 1 (first mutation) + the second mutation's triggers wanting 2 each from the library of one card.
    expect(onBattlefield(g, 'Plains', 0)).toBe(2);
    expect(g.state.seats[0]?.library).toHaveLength(0);
    g.expect.invariants();
  });
});

describe("exile the top card of each opponent's library face down, then look at and play those cards for as long as they remain exiled", () => {
  const table = () =>
    scenario({ seats: 3 })
      .seat(0)
      .hand(THIEF, THIEF)
      .battlefield('Swamp', { count: 12 })
      .battlefield('Mountain', { count: 12 })
      .battlefield(BEARS, { label: 'bears' })
      .library('Plains', 'Plains')
      .seat(1)
      .library(BOLT, 'Swamp', 'Swamp')
      .seat(2)
      .library('Forest', BEARS, 'Forest')
      .build();

  test("the top card of every opponent's library is exiled face down, and the controller's library is not touched", () => {
    const g = table();
    mutateOnto(g, THIEF, 'bears');
    g.passAll();
    g.expect.zone(BOLT, 'exile', { seat: 1 });
    g.expect.zone('Forest', 'exile', { seat: 2 });
    expect(g.state.seats[1]?.library).toHaveLength(2);
    expect(g.state.seats[2]?.library).toHaveLength(2);
    expect(g.state.seats[0]?.library).toHaveLength(2);
    const bolt = g.state.objects[g.id(exiled(BOLT, 1))];
    expect(bolt?.exiledFaceDown).toBe(true);
    // Only the controller looked at them.
    expect(bolt?.lookers).toEqual([0]);
    expect(g.state.objects[g.id(exiled('Forest', 2))]?.lookers).toEqual([0]);
    g.expect.invariants();
  });

  test("the controller may cast the opponent's exiled card, paying its cost, and a land is played as a land", () => {
    const g = table();
    mutateOnto(g, THIEF, 'bears');
    g.passAll();
    g.expect.legal(0, { cast: exiled(BOLT, 1) });
    g.expect.legal(0, { playLand: exiled('Forest', 2) });
    g.act(0).cast(exiled(BOLT, 1), { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 37);
    g.expect.zone(BOLT, 'graveyard', { seat: 1 });
    g.act(0).playLand(exiled('Forest', 2));
    g.expect.zone('Forest', 'battlefield', { seat: 0 });
  });

  test('the permission does not change when the cards can be cast: an instant any time, a land only in a main phase', () => {
    const g = table();
    mutateOnto(g, THIEF, 'bears');
    g.passAll();
    g.expect.legal(0, { cast: exiled(BOLT, 1) });
    g.expect.legal(0, { playLand: exiled('Forest', 2) });
    g.advanceTo('beginningOfCombat');
    g.expect.legal(0, { cast: exiled(BOLT, 1) });
    g.expect.illegal(0, { playLand: exiled('Forest', 2) });
  });

  test('a player other than the controller can not play them', () => {
    const g = table();
    mutateOnto(g, THIEF, 'bears');
    g.passAll();
    g.expect.illegal(1, { cast: exiled(BOLT, 1) });
    g.expect.illegal(2, { cast: exiled(BOLT, 1) });
  });
});
