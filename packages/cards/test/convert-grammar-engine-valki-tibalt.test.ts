// Valki, God of Lies // Tibalt, Cosmic Impostor (issue 143), read from the real Oracle text of the golden corpus through the grammar only (no override) and played through applyAction.
// Front: "When Valki enters, each opponent reveals their hand. For each opponent, exile a creature card they revealed this way until Valki leaves the battlefield." and "{X}: Choose a
// creature card exiled with Valki with mana value X. Valki becomes a copy of that card."
// Back: "As Tibalt enters, you get an emblem with "You may play cards exiled with Tibalt, Cosmic Impostor, and you may spend mana as though it were mana of any color to cast those
// spells."" and the loyalty abilities that exile (+2, -3, -8), whose cards the emblem reads.
// Pins (CR numbers unchecked, the CR text was not at hand): CR 114.1-114.4 (emblems), 607.2a (linked abilities: "exiled with"), 610.3 (until leaves), 701.20a (reveal), 707.2 and 707.9
// (becomes a copy), 609.4b (mana as though any color), 113.7a and 608.2h (last-known information), 614.12 (as it enters).
import { type ObjectId, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const CARD = real('Valki, God of Lies // Tibalt, Cosmic Impostor');
const NAME = CARD.name;
const BEARS = 'Grizzly Bears'; // {1}{G}, 2/2
const ANGEL = 'Serra Angel'; // {3}{W}{W}, 4/4 flying vigilance
const FILLER = ['Island', 'Island', 'Island', 'Island'] as const;

/** Valki in the hand (to cast) or on the battlefield of seat 0, with the hands of the other seats given. */
const valkiGame = (hands: readonly (readonly string[])[], cast = true) => {
  const b = scenario({ seats: (hands.length + 1) as 2 | 3 | 4 })
    .define(CARD)
    .seat(0)
    .library(...FILLER)
    .battlefield('Swamp', 'Swamp', 'Swamp', 'Mountain');
  if (cast) b.hand(NAME, 'Lightning Bolt');
  else b.hand('Lightning Bolt').battlefield(NAME, { label: 'valki' });
  hands.forEach((hand, i) => {
    b.seat((i + 1) as 1 | 2 | 3)
      .library(...FILLER)
      .hand(...hand);
  });
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

const nameOfValki = (g: ScenarioGame) =>
  g.view(0).battlefield.find((o) => o.id === g.id(NAME))?.name;

describe('Valki, God of Lies (front face)', () => {
  test('the card is valid and every line is read', () => {
    expect(validateCard(CARD)).toEqual([]);
    expect(CARD.faces[0]?.abilities.length).toBe(2);
    expect(CARD.faces[1]?.abilities.some((a) => a.kind === 'replacement')).toBe(true);
  });

  test('entering: each opponent reveals their hand, a creature card of each is exiled, the rest stays', () => {
    const g = valkiGame([[BEARS, ANGEL, 'Island'], [BEARS]]);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    // The first opponent has two creature cards: the controller of Valki chooses (they are not the owner).
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards({ name: ANGEL, zone: 'hand', seat: 1 });
    g.passAll();
    g.expect.zone(ANGEL, 'exile', { seat: 1 });
    g.expect.zone(BEARS, 'hand', { seat: 1 });
    g.expect.zone('Island', 'hand', { seat: 1 });
    // The second opponent has one creature card, which is exiled without a question.
    g.expect.zone(BEARS, 'exile', { seat: 2 });
    // Both hands were shown to everyone (CR 701.20a).
    g.expect.eventLog([
      { kind: 'cardsRevealed', seat: 1, from: 'hand' },
      { kind: 'cardsRevealed', seat: 2, from: 'hand' },
    ]);
    g.expect.invariants();
  });

  test('an opponent with no creature card loses nothing, in a game of four seats', () => {
    const g = valkiGame([['Island', 'Island'], [BEARS], ['Island']]);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 2 });
    g.expect.handSize(1, 2);
    g.expect.handSize(3, 1);
    g.expect.invariants();
  });

  test('the cards come back when Valki leaves the battlefield', () => {
    const g = valkiGame([[BEARS], [ANGEL]]);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone(ANGEL, 'exile', { seat: 2 });
    // Valki is a 2/1: a Lightning Bolt kills it.
    g.act(0).cast('Lightning Bolt', { targets: [NAME], pay: true });
    g.passAll();
    // CR 610.3: the second one-shot effect returns each card to its previous zone, the hand it was exiled from.
    g.expect.zone(BEARS, 'hand', { seat: 1 });
    g.expect.zone(ANGEL, 'hand', { seat: 2 });
    g.expect.invariants();
  });

  test('{X}: Valki becomes a copy of a creature card exiled with it that has mana value X', () => {
    const g = valkiGame([[BEARS], [ANGEL]]);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(0).activate(NAME, { x: 2, pay: true });
    g.passAll();
    // Mana value 2 is the Bears.
    expect(nameOfValki(g)).toBe(BEARS);
    g.expect.pt(NAME, 2, 2);
    g.expect.invariants();
  });

  test('{X}: with no creature card of mana value X exiled with it, nothing happens', () => {
    const g = valkiGame([[BEARS], []]);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(0).activate(NAME, { x: 1, pay: true });
    g.passAll();
    expect(nameOfValki(g)).toBe('Valki, God of Lies');
    g.expect.pt(NAME, 2, 1);
  });

  test('a card that is not exiled with Valki is not a card to copy', () => {
    // Valki was never cast here, so nothing is exiled with it: the ability finds no card.
    const g = valkiGame([[BEARS]], false);
    g.act(0).activate(NAME, { x: 2, pay: true });
    g.passAll();
    expect(nameOfValki(g)).toBe('Valki, God of Lies');
  });
});

const tibaltGame = () =>
  scenario({ seats: 3 })
    .define(CARD)
    .seat(0)
    .hand(NAME, 'Lightning Bolt')
    .battlefield('Swamp', 'Mountain', 'Mountain')
    .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
    .library(...FILLER)
    .seat(1)
    .battlefield(BEARS)
    .library(BEARS, 'Forest', ...FILLER)
    .seat(2)
    .library(ANGEL, ...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('Tibalt, Cosmic Impostor (back face)', () => {
  const enter = () => {
    const g = tibaltGame();
    g.act(0).cast(NAME, { face: 1, pay: true });
    g.passAll();
    return g;
  };

  test('as Tibalt enters its controller gets an emblem, with no stack object in between', () => {
    const g = enter();
    const emblems = (g.state.seats[0]?.command ?? []).filter(
      (id) => g.state.objects[id]?.emblem === true,
    );
    expect(emblems).toHaveLength(1);
    expect(g.state.objects[emblems[0] as ObjectId]?.emblemSource).toBe(g.id(NAME));
    g.expect.invariants();
  });

  test('+2: the top card of each library is exiled and its controller may play them, with any color of mana', () => {
    const g = enter();
    g.act(0).activate(NAME, { ability: 1 });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone(ANGEL, 'exile', { seat: 2 });
    // The Bears ({1}{G}) are paid with no green source at all.
    g.act(0).cast({ name: BEARS, seat: 1, zone: 'exile' }, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a card that was not exiled with Tibalt is not one to play', () => {
    const g = enter();
    g.expect.illegal(0, { cast: { name: BEARS, seat: 1, zone: 'library' } });
  });

  test('-3: the creature it exiles is playable, and the permission outlives Tibalt (last-known information)', () => {
    const g = enter();
    g.act(0).activate(NAME, {
      ability: 2,
      targets: [{ name: BEARS, seat: 1, zone: 'battlefield' }],
    });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    // Tibalt has two loyalty left and dies to damage.
    g.act(0).cast('Lightning Bolt', { targets: [NAME], pay: true });
    g.passAll();
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    // The card is still one "exiled with Tibalt": the emblem keeps the link.
    g.act(0).cast({ name: BEARS, seat: 1, zone: 'exile' }, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the exile of every loyalty ability that exiles is linked, the -8 included', () => {
    const exiles = (CARD.faces[1]?.abilities ?? []).flatMap((a) =>
      a.kind === 'activated' ? [JSON.stringify(a.effect)] : [],
    );
    expect(exiles.length).toBe(3);
    for (const text of exiles) expect(text).toContain('"linked":true');
  });
});
