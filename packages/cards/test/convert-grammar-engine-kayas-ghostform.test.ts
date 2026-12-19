// Issue 1129 (Eriette deck): the real Kaya's Ghostform goes through the grammar with no override and is played through applyAction.
// Pins: CR 303.4b ("enchanted permanent" is whatever the Aura enchants), CR 603.6c and 603.10a (a leaves-the-battlefield ability looks back in time, so the Aura
// that leaves with its host or goes to the graveyard after it still sees the event), CR 700.4 ("dies"), CR 400.7 (the card in the graveyard or exile is a new object,
// and one that has left that zone is not returned), CR 110.2a (under "your" control, whoever owned the permanent).
// The board uses the engine's fixtures (Grizzly Bears, Lightning Bolt, the basic lands), the real Swords to Plowshares and SYNTHETIC cards.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const GHOSTFORM = real("Kaya's Ghostform");
const SWORDS = real('Swords to Plowshares');
const WIPE = parsed('SYNTHETIC Mass Exile', 'Sorcery', 'Exile all nonland permanents.', {
  manaCost: '{W}',
  colors: ['W'],
});
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

test('the card is supported and validates', () => {
  expect(validateCard(GHOSTFORM)).toEqual([]);
  expect(validateCard(WIPE)).toEqual([]);
});

test('the lowering: the host leaving for a graveyard or exile, and the card it became in either zone', () => {
  const trigger = GHOSTFORM.faces[0]?.abilities.find((a) => a.kind === 'triggered');
  expect(trigger).toMatchObject({
    trigger: { kind: 'leavesBattlefield', what: { kind: 'attached' }, to: ['graveyard', 'exile'] },
    effect: {
      kind: 'moveToZone',
      objects: { kind: 'triggerCard', zones: ['graveyard', 'exile'] },
      to: 'battlefield',
      controller: 'you',
    },
  });
});

describe("Kaya's Ghostform: \"When enchanted permanent dies or is put into exile, return that card to the battlefield under your control.\"", () => {
  // Three seats: the Aura's controller, the player who removes the creature, and a third who only watches (the ability names no opponent).
  const board = (options: { readonly stolen?: boolean } = {}) =>
    scenario({ seats: 3 })
      .define(GHOSTFORM)
      .define(SWORDS)
      .define(WIPE)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(GHOSTFORM.name, { attachedTo: BEARS })
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .hand(SWORDS.name)
      .hand(WIPE.name)
      .battlefield('Mountain')
      .battlefield('Plains')
      .battlefield(BEARS, options.stolen === true ? { controller: 0 } : {})
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();

  test('the creature dies: its card returns, and the Aura stays in the graveyard', () => {
    const g = board({ stolen: true });
    g.act(1).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.passAll();
    // CR 110.2a: under the control of the Aura's controller, not the card's owner (seat 1).
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(GHOSTFORM.name, 'graveyard', { seat: 0 });
  });

  test('the creature is exiled: its card returns from exile under your control', () => {
    const g = board({ stolen: true });
    g.act(1).cast(SWORDS.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(GHOSTFORM.name, 'graveyard', { seat: 0 });
  });

  test('the Aura and the creature are exiled together: the ability still triggers and returns the creature (ruling 2019-05-03)', () => {
    const g = board({ stolen: true });
    g.act(1).cast(WIPE.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(GHOSTFORM.name, 'exile', { seat: 0 });
  });
});
