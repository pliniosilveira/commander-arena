// Nature's Vengeance deck (issue 208): Reality Scramble read from its real Oracle text and run by the engine at three seats. "Put target permanent you own on the bottom of your library.
// Reveal cards from the top of your library until you reveal a card that shares a card type with that permanent. Put that card onto the battlefield and the rest on the bottom of
// your library in a random order. Retrace".
// Pins: CR 108.3 and 115.1 (a target permanent you own, whoever controls it), CR 608.2h and 113.7a (the target is read as it last existed on the battlefield), CR 205.2a (any shared card
// type), CR 701.20 (reveal until), CR 110.2a (the card found enters under the control of the player doing it), CR 702.81a (retrace: from the graveyard, discarding a land card).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const SCRAMBLE = real('Reality Scramble');
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const GOLEM = 'SYNTHETIC Braids Golem'; // an artifact creature (engine fixture)
const SOL_RING = 'Sol Ring';
const FILLER = ['Island', 'Island', 'Island', 'Island'];

describe('Reality Scramble', () => {
  test('the lowering is a move to the bottom of the library, then a reveal until a card sharing a type with the one target', () => {
    expect(SCRAMBLE.faces[0]?.spell).toMatchObject({
      targets: [{ id: 't1', what: { kind: 'object', filter: { ownedByYou: true } } }],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'moveToZone', to: 'library', position: 'bottom' },
          { kind: 'revealUntil', filter: { sharesCardTypeWith: 'target' }, put: 'battlefield' },
        ],
      },
    });
  });

  test('a creature you own that an opponent controls can be the target; the card found enters under your control (ruling: the owner)', () => {
    const g = scenario({ seats: 3 })
      .define(SCRAMBLE)
      .seat(0)
      .hand(SCRAMBLE.name)
      .battlefield('Mountain', { count: 4 })
      .battlefield(BEARS, { controller: 1 })
      .library('Island', SPIDER, 'Plains')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(SCRAMBLE.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    expect(g.find({ name: BEARS, zone: 'library', seat: 0 })).toHaveLength(1);
    expect(g.find({ name: BEARS, zone: 'battlefield' })).toHaveLength(0);
    g.expect.invariants();
  });

  test('an artifact creature stops at the first artifact card or the first creature card (ruling: any shared type)', () => {
    const run = (library: readonly string[]) => {
      const g = scenario({ seats: 3 })
        .define(SCRAMBLE)
        .seat(0)
        .hand(SCRAMBLE.name)
        .battlefield('Mountain', { count: 4 })
        .battlefield(GOLEM)
        .library(...library)
        .seat(1)
        .library(...FILLER)
        .seat(2)
        .library(...FILLER)
        .at('precombatMain', { active: 0, turn: 3 })
        .build();
      g.act(0).cast(SCRAMBLE.name, { targets: [GOLEM], pay: true });
      g.passAll();
      return g;
    };
    const artifactFirst = run(['Island', SOL_RING, BEARS]);
    artifactFirst.expect.zone(SOL_RING, 'battlefield', { seat: 0 });
    artifactFirst.expect.zone(BEARS, 'library', { seat: 0 });
    const creatureFirst = run(['Island', BEARS, SOL_RING]);
    creatureFirst.expect.zone(BEARS, 'battlefield', { seat: 0 });
    creatureFirst.expect.zone(SOL_RING, 'library', { seat: 0 });
  });

  test('retrace: cast from the graveyard by discarding a land card, and it goes back to the graveyard', () => {
    const g = scenario({ seats: 3 })
      .define(SCRAMBLE)
      .seat(0)
      .graveyard(SCRAMBLE.name)
      .hand('Forest')
      .battlefield('Mountain', { count: 4 })
      .battlefield(BEARS)
      .library('Island', SPIDER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(SCRAMBLE.name, { alternative: 'retrace', targets: [BEARS], pay: true });
    // The only land card in hand is the one discarded, with no choice to make.
    g.passAll();
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.zone(SCRAMBLE.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});
