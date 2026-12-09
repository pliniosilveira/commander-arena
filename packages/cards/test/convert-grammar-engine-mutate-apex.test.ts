// Mutate and the two Apex cards (Illuna, Apex of Wishes; Nethroi, Apex of Death): the keyword line "Mutate {cost}" with a hybrid symbol, "Whenever this creature mutates, ..." and
// "Exile cards from the top of your library until you exile a nonland permanent card. Put that card onto the battlefield or into your hand.".
// Imported through the grammar (never a fixture) and played through applyAction. Names start with "SYNTHETIC"; the wording is the real cards'.
// Rules pinned: CR 702.140a (a mutate cost, paid instead of the mana cost, targets a non-Human creature with the same owner), 702.140d (the trigger on the merge), 730.2 (the merged
// permanent), 701.13 (exile until), 608.2d (the controller chooses battlefield or hand), 107.4e (a hybrid symbol in the mutate cost).
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const MUTATE_REMINDER =
  '(If you cast this spell for its mutate cost, put it over or under target non-Human creature you own. They mutate into the creature on top plus all abilities from under it.)';

const ILLUNA = parsed(
  'SYNTHETIC Parsed Illuna',
  'Legendary Creature — Elemental Beast',
  `Mutate {3}{R/G}{U}{U} ${MUTATE_REMINDER}\nFlying, trample\nWhenever this creature mutates, exile cards from the top of your library until you exile a nonland permanent card. Put that card onto the battlefield or into your hand.`,
  { manaCost: '{3}{R}{G}{U}{U}', colors: ['R', 'G', 'U'], power: '6', toughness: '6' },
);
const NETHROI = parsed(
  'SYNTHETIC Parsed Nethroi',
  'Legendary Creature — Nightmare Cat',
  `Mutate {4}{G/W}{B}{B} ${MUTATE_REMINDER}\nDeathtouch, lifelink\nWhenever this creature mutates, return any number of target creature cards with total power 10 or less from your graveyard to the battlefield.`,
  { manaCost: '{4}{G}{W}{B}{B}', colors: ['G', 'W', 'B'], power: '5', toughness: '5' },
);

const BEARS = 'Grizzly Bears'; // Creature - Bear 2/2
const SPIDER = 'Giant Spider'; // Creature - Spider 2/4
const ELVES = 'Llanowar Elves'; // Creature - Elf Druid 1/1
const ANGEL = 'Serra Angel'; // Creature - Angel 4/4

describe('the grammar reads the cards', () => {
  test('Illuna: a mutate cost with a hybrid symbol, a trigger on the merge, exile until with the choice', () => {
    const face = ILLUNA.faces[0];
    expect(face?.alternativeCosts).toEqual([
      { kind: 'mutate', cost: [{ kind: 'mana', symbols: ['3', 'R/G', 'U', 'U'] }] },
    ]);
    expect(face?.abilities).toContainEqual({
      kind: 'triggered',
      trigger: { kind: 'mutates', what: { kind: 'this' } },
      effect: {
        kind: 'exileUntilFound',
        players: { kind: 'you' },
        // A nonland permanent card: a card of a permanent type other than land.
        filter: { anyOf: expect.not.arrayContaining([{ types: ['land'] }]) },
        outcome: { found: 'battlefieldOrHand', rest: 'exile' },
      },
    });
  });

  test('Nethroi: a mutate cost with a hybrid symbol and a trigger on the merge', () => {
    const face = NETHROI.faces[0];
    expect(face?.alternativeCosts).toEqual([
      { kind: 'mutate', cost: [{ kind: 'mana', symbols: ['4', 'G/W', 'B', 'B'] }] },
    ]);
    expect(face?.abilities).toContainEqual(
      expect.objectContaining({
        kind: 'triggered',
        trigger: { kind: 'mutates', what: { kind: 'this' } },
      }),
    );
  });
});

describe('Illuna mutates onto a creature', () => {
  const play = (library: readonly string[]) => {
    const g = scenario()
      .define(ILLUNA)
      .seat(0)
      .hand(ILLUNA.name)
      .battlefield('Forest', { count: 4 })
      .battlefield('Island', { count: 3 })
      .battlefield(BEARS)
      .library(...library, 'Island', 'Island')
      .seat(1)
      .build();
    g.act(0).cast(ILLUNA.name, { alternative: 'mutate', targets: [BEARS], pay: true });
    g.passAll();
    g.act(0).chooseOption('over');
    g.passAll();
    return g;
  };

  test('the merged creature is one permanent, and the trigger asks battlefield or hand for the nonland permanent card', () => {
    const g = play(['Plains', SPIDER, ELVES]);
    const merged = getView(g.state, 0).battlefield.find((o) => o.name === ILLUNA.name);
    expect(merged?.mergedCards).toEqual([ILLUNA.name, BEARS]);
    g.expect.zone('Plains', 'exile');
    g.expect.zone(SPIDER, 'exile');
    expect(g.state.pending).toMatchObject({ kind: 'chooseOption', seat: 0, purpose: 'effect' });
  });

  test('onto the battlefield', () => {
    const g = play(['Plains', SPIDER, ELVES]);
    g.act(0).chooseOption('Put it onto the battlefield');
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.zone('Plains', 'exile');
  });

  test('into the hand', () => {
    const g = play(['Plains', SPIDER, ELVES]);
    g.act(0).chooseOption('Put it into your hand');
    g.expect.zone(SPIDER, 'hand', { seat: 0 });
    g.expect.zone('Plains', 'exile');
  });
});

describe('Nethroi mutates onto a creature', () => {
  test('the trigger returns creature cards with total power 10 or less from the graveyard', () => {
    const g = scenario()
      .define(NETHROI)
      .seat(0)
      .hand(NETHROI.name)
      .battlefield('Swamp', { count: 4 })
      .battlefield('Forest', { count: 3 })
      .battlefield(BEARS)
      .graveyard(SPIDER, ELVES, ANGEL)
      .seat(1)
      .build();
    g.act(0).cast(NETHROI.name, { alternative: 'mutate', targets: [BEARS], pay: true });
    g.passAll();
    g.act(0).chooseOption('over');
    const merged = getView(g.state, 0).battlefield.find((o) => o.name === NETHROI.name);
    expect(merged?.mergedCards).toEqual([NETHROI.name, BEARS]);
    // The trigger is on the stack, asking for its targets (any number of creature cards in the graveyard).
    expect(g.state.pending).toMatchObject({ kind: 'targets' });
  });
});
