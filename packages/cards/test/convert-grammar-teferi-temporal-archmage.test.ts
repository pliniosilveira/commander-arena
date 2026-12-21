// Teferi, Temporal Archmage (Commodore Guff deck, issue 1209): "−10: You get an emblem with "You may activate loyalty abilities of planeswalkers you control on any player's turn any
// time you could cast an instant."" The REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction with 3 seats.
// Pins: CR 114.4 (the emblem's static ability works from the command zone), 606.3 (the timing of a loyalty ability, still once a turn for each permanent). Ruling (2014-11-07): a
// planeswalker may be activated once on your turn and once on each opponent's turn. The SYNTHETIC lines below are named so.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const TEFERI = real('Teferi, Temporal Archmage');
const WALKER = 'SYNTHETIC Loyalty Walker';
const BOLT = 'Lightning Bolt';
const FILLER = Array.from({ length: 8 }, () => 'Island');
const LINE =
  "You may activate loyalty abilities of planeswalkers you control on any player's turn any time you could cast an instant.";
const STATIC = {
  kind: 'static',
  static: {
    kind: 'instantSpeedLoyalty',
    planeswalkers: { types: ['planeswalker'], controller: 'you' },
  },
};

describe('the real card, whole', () => {
  test('it is valid, and its commander line is read', () => {
    expect(validateCard(TEFERI)).toEqual([]);
    expect(TEFERI.faces[0]?.abilities).toContainEqual({
      kind: 'keyword',
      keyword: { kind: 'canBeCommander' },
    });
  });

  test('the [−10] gives an emblem with the static permission', () => {
    expect(TEFERI.faces[0]?.abilities[2]).toMatchObject({
      kind: 'activated',
      cost: [{ kind: 'loyalty', change: -10 }],
      effect: { kind: 'createEmblem', abilities: [STATIC], text: LINE },
    });
  });

  test("with the emblem, another walker is activated on an opponent's turn in response to a spell, once", () => {
    const g = scenario({ seats: 3 })
      .define(TEFERI)
      .seat(0)
      .library(...FILLER)
      .battlefield(TEFERI.name, { counters: { loyalty: 10 } })
      .battlefield(WALKER)
      .seat(1)
      .library(...FILLER)
      .battlefield('Mountain')
      .hand(BOLT)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(TEFERI.name, { ability: 2 });
    g.passAll();
    // Teferi left with 0 loyalty (CR 704.5i); the emblem stays.
    g.expect.zone(TEFERI.name, 'graveyard', { seat: 0 });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(1).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).activate(WALKER, { ability: 0 });
    g.expect.stack([`${WALKER} (ability)`, BOLT]);
    g.passAll();
    g.expect.counters(WALKER, { loyalty: 5 });
    g.expect.life(0, 42);
    g.act(1).pass();
    g.act(2).pass();
    expect(g.act(0).try.activate(WALKER, { ability: 0 }).ok).toBe(false);
    g.expect.invariants();
  });

  test("without the emblem, the walker waits for its controller's main phase", () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(WALKER)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).pass();
    g.act(2).pass();
    expect(g.act(0).try.activate(WALKER, { ability: 0 }).ok).toBe(false);
  });
});

describe('the grammar reads the line as a static ability (SYNTHETIC)', () => {
  test('on a permanent', () => {
    const card = parsed('SYNTHETIC Archmage Relic', 'Artifact', LINE, { manaCost: '{3}' });
    expect(card.faces[0]?.abilities).toEqual([STATIC]);
  });

  test('of one planeswalker type', () => {
    const card = parsed(
      'SYNTHETIC Archmage Relic Two',
      'Artifact',
      LINE.replace('of planeswalkers', 'of Jace planeswalkers'),
      { manaCost: '{3}' },
    );
    expect(card.faces[0]?.abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'instantSpeedLoyalty',
          planeswalkers: { types: ['planeswalker'], subtypes: ['Jace'], controller: 'you' },
        },
      },
    ]);
  });

  test("the emblem in single quotes (as inside a granted ability, Teferi's Talent)", () => {
    const card = parsed(
      'SYNTHETIC Single Quote Archmage',
      'Legendary Planeswalker — Teferi',
      `−10: You get an emblem with '${LINE}'`,
      { manaCost: '{4}{U}{U}', loyalty: '5' },
    );
    expect(card.faces[0]?.abilities[0]).toMatchObject({
      kind: 'activated',
      effect: { kind: 'createEmblem', abilities: [STATIC], text: LINE },
    });
  });
});
