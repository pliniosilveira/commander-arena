// A merged permanent and the commander rules (CR 903.3c, 903.9a, 903.9b, 903.9c, 903.10a; CR 730): if a player's commander is a component of a merged permanent, the merged permanent is that
// player's commander (CR 903.3c), wherever in the stack of components the commander card is. It deals commander damage under the commander card (CR 903.10a); when it dies or is exiled
// each component card is an object of its own and only the commander card may go to the command zone (CR 903.9a); when it would be put into its owner's hand or library and the owner chooses
// the command zone, that permanent and each component that is not a commander are put into the zone it would have gone to and the commander card into the command zone (CR 903.9c). A merge that
// would hold two commander cards is not built: the mutating spell resolves as a creature spell. Cards are SYNTHETIC (src/cards/fixtures/synthetic-mutate.ts) except the real filler cards.
import { describe, expect, test } from 'vitest';
import { checkInvariants } from '../src/index';
import { scenario } from '../src/testing/index';
import { settle } from './meld-helpers';

const LEGEND = 'SYNTHETIC Mutate Legend'; // {2}{G}{G} legendary 3/3, mutate {1}{G}
const WOLF = 'SYNTHETIC Mutate Wolf'; // 2/2 trample
const BEARS = 'Grizzly Bears';

/** The commander at the bottom, the Wolf on top of it: the permanent is a Wolf whose commander card is under. */
const underWolf = (...hand: string[]) =>
  scenario()
    .seat(0)
    .battlefield(WOLF, { label: 'wolf', merged: ['legend'] })
    .battlefield(LEGEND, { label: 'legend', commander: true })
    .battlefield('Swamp', 'Swamp', 'Swamp', 'Plains', 'Island', 'Island')
    .hand(...hand)
    .library('Island', { count: 6 })
    .seat(1)
    .library('Island', { count: 6 })
    .build();

describe('the merged permanent is the commander (CR 903.3c)', () => {
  test('the view says so with the commander card under another top card, and invariants hold', () => {
    const g = underWolf();
    const view = g.object('wolf');
    expect(view.merged).toHaveLength(2);
    const seat0 = g.state.cards[view.merged?.[1]?.card as never];
    expect(seat0?.isCommander).toBe(true);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('it deals commander damage under the commander card (CR 903.10a)', () => {
    const g = scenario()
      .seat(0)
      .battlefield(WOLF, { label: 'wolf', merged: ['legend'] })
      .battlefield(LEGEND, { label: 'legend', commander: true })
      .library('Island', { count: 8 })
      .seat(1)
      .library('Island', { count: 8 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('wolf');
    g.advanceTo('postcombatMain');
    // The Wolf on top is a 2/2, and the damage is the commander's.
    g.expect.life(1, 38);
    g.expect.commanderDamage(1, LEGEND, 2);
  });
});

describe('it dies: the commander card may go to the command zone (CR 903.9a)', () => {
  test('two cards in the graveyard, one question about the commander card, and only it moves', () => {
    const g = underWolf('Murder');
    g.act(0).cast('Murder', { targets: ['wolf'], pay: true });
    g.passAll();
    // The question is about the commander card alone (CR 903.9a); with it gone only one card is left in the graveyard, so no order is asked.
    g.expect.pending('commanderZone', 0);
    g.act(0).sendToCommandZone();
    settle(g);
    g.expect.zone(LEGEND, 'command', { seat: 0 });
    g.expect.zone(WOLF, 'graveyard', { seat: 0 });
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('declined: both stay in the graveyard', () => {
    const g = underWolf('Murder');
    g.act(0).cast('Murder', { targets: ['wolf'], pay: true });
    g.passAll();
    g.act(0).declineCommandZone();
    settle(g);
    g.expect.zone(LEGEND, 'graveyard', { seat: 0 });
    g.expect.zone(WOLF, 'graveyard', { seat: 0 });
  });
});

describe('it would be put into its owner hand or library: the replacement effect (CR 903.9b, 903.9c)', () => {
  test('returned to hand, put into the command zone: the commander card goes there, the other card to the hand', () => {
    const g = underWolf('Unsummon');
    g.act(0).cast('Unsummon', { targets: ['wolf'], pay: true });
    settle(g);
    g.expect.pending('commanderZone', 0);
    g.act(0).sendToCommandZone();
    g.expect.zone(LEGEND, 'command', { seat: 0 });
    g.expect.zone(WOLF, 'hand', { seat: 0 });
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('returned to hand, declined: both cards go to the hand', () => {
    const g = underWolf('Unsummon');
    g.act(0).cast('Unsummon', { targets: ['wolf'], pay: true });
    settle(g);
    g.act(0).declineCommandZone();
    g.expect.zone(LEGEND, 'hand', { seat: 0 });
    g.expect.zone(WOLF, 'hand', { seat: 0 });
  });

  test('put on top of the library, put into the command zone: the other card goes to the library', () => {
    const g = underWolf('SYNTHETIC Meld Tuck');
    g.act(0).cast('SYNTHETIC Meld Tuck', { targets: ['wolf'], pay: true });
    settle(g);
    g.expect.pending('commanderZone', 0);
    g.act(0).sendToCommandZone();
    g.expect.zone(LEGEND, 'command', { seat: 0 });
    g.expect.zone(WOLF, 'library', { seat: 0 });
    g.expect.librarySize(0, 7);
  });
});

describe('a merge that would hold two commander cards (CR 903.3c, docs/ROADMAP.md)', () => {
  test('the mutating spell resolves as a creature spell: the commander is not merged with another commander', () => {
    const g = scenario()
      .seat(0)
      .commander(LEGEND)
      .battlefield('Forest', { count: 4 })
      .battlefield(WOLF, { commander: true })
      .seat(1)
      .build();
    g.act(0).cast(LEGEND, { alternative: 'mutate', targets: [WOLF], pay: true });
    g.passAll();
    g.expect.zone(LEGEND, 'battlefield', { seat: 0 });
    expect(g.state.battlefield.some((id) => g.state.objects[id]?.merged !== undefined)).toBe(false);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('a commander that mutates onto a creature that is not a commander is merged, and it is the commander', () => {
    const g = scenario()
      .seat(0)
      .commander(LEGEND)
      .battlefield('Forest', { count: 4 })
      .battlefield(BEARS)
      .seat(1)
      .build();
    g.act(0).cast(LEGEND, { alternative: 'mutate', targets: [BEARS], pay: true });
    g.passAll();
    g.act(0).chooseOption('under');
    const merged = g.state.battlefield
      .map((id) => g.state.objects[id])
      .find((o) => o?.merged !== undefined);
    expect(merged?.merged).toHaveLength(2);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});
