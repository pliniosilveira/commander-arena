// "Put target creature card from an opponent's graveyard onto the battlefield tapped under your control, then exile that player's graveyard." (Nurgle's Conscription, The Ruinous
// Powers deck): "that player" is the owner of the card the spell targeted (CR 404.1, 108.3), found by the binding pass; run through applyAction with three seats. Pins: CR 110.2a
// (the permanent enters under the controller of the effect), CR 406.1 (exile), CR 404.1 (only that player's graveyard is exiled). The spell is SYNTHETIC (named so) with the real sentence.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const TEXT =
  "Put target creature card from an opponent's graveyard onto the battlefield tapped under your control, then exile that player's graveyard.";
const SPELL = parsed('SYNTHETIC Conscript Graveyard', 'Instant', TEXT, { manaCost: '{4}{B}' });
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const GOBLIN = 'Raging Goblin';

describe('the lowering of "... then exile that player\'s graveyard"', () => {
  test('exiles the cards owned by the owner of the target card', () => {
    expect(SPELL.faces[0]?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'moveToZone', to: 'battlefield', controller: 'you', tapped: true },
        {
          kind: 'exile',
          objects: {
            kind: 'each',
            filter: {
              zone: 'graveyard',
              owner: { kind: 'ownerOf', of: { kind: 'target', id: 't1' } },
            },
          },
        },
      ],
    });
  });
});

describe("Nurgle's Conscription style spell (CR 404.1, 110.2a, 406.1)", () => {
  test('the creature enters tapped under your control and only its former owner’s graveyard is exiled', () => {
    const g = scenario({ seats: 3 })
      .define(SPELL)
      .seat(0)
      .hand(SPELL.name)
      .pool('BBBBB')
      .graveyard(GOBLIN)
      .seat(1)
      .graveyard(BEARS, ANGEL)
      .seat(2)
      .graveyard(BEARS, GOBLIN)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SPELL.name, { targets: [{ name: ANGEL, seat: 1 }], pay: true });
    g.passAll();
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.tapped(ANGEL, true);
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.zone(GOBLIN, 'graveyard', { seat: 2 });
    g.expect.zone(GOBLIN, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});
