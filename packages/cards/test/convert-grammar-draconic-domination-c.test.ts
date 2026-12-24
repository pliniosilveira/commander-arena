// Intet, the Dreamer, Taigam, Ojutai Master and Spellbound Dragon (Draconic Domination deck, issue 215): the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card
// with no override and is played through applyAction, on 2 and 3 seats. Pins: CR 406.3 (face down), 611.2b ("for as long as"), 101.2 (can't be countered), 702.88a (Rebound gained on the
// stack), 508.1 ("attacked this turn") and 608.2c (the discarded card).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const INTET = real('Intet, the Dreamer');
const TAIGAM = real('Taigam, Ojutai Master');
const SPELLBOUND = real('Spellbound Dragon');
const BOLT = 'Lightning Bolt';
const COUNTER = 'Counterspell';
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 12 }, () => 'Mountain');
const LANDS = ['Mountain', 'Mountain', 'Island', 'Island', 'Forest', 'Forest'];

/** The one card in exile. */
const exiled = (g: ReturnType<ReturnType<typeof scenario>['build']>) =>
  Object.values(g.state.objects).find((o) => o.zone === 'exile');

/** Moves to seat 0's declare attackers decision and attacks seat 1. */
function attackSeat1(g: ReturnType<ReturnType<typeof scenario>['build']>, name: string) {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: name, target: { player: 1 } }]);
}

test('the three cards are valid', () => {
  for (const card of [INTET, TAIGAM, SPELLBOUND]) expect(validateCard(card)).toEqual([]);
});

describe.each([2, 3] as const)('Intet with %i seats', (seats) => {
  const build = (top: string) => {
    let b = scenario({ seats })
      .define(INTET)
      .seat(0)
      .library(top, ...FILLER)
      .battlefield(INTET.name, ...LANDS);
    for (let s = 1; s < seats; s += 1) {
      b = b.seat(s as 1 | 2).library(...FILLER);
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  const hit = (top: string, pay = true) => {
    const g = build(top);
    attackSeat1(g, INTET.name);
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    if (!pay) {
      g.act(0).decline();
      return g;
    }
    g.act(0).accept();
    if (g.state.pending?.kind === 'payMana') g.act(0).payAuto();
    g.passAll();
    return g;
  };

  test('the card is exiled face down, seen by the controller only, and played free', () => {
    const g = hit(BEARS);
    const card = exiled(g);
    expect(card?.exiledFaceDown).toBe(true);
    expect(card?.lookers).toEqual([0]);
    g.advanceTo('postcombatMain');
    // No mana is needed: the lands left untapped after paying {2}{U} are not used.
    g.act(0).cast(BEARS, { alternative: 'free' });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield');
    g.expect.invariants();
  });

  test('a land is played as a land', () => {
    const g = hit('Swamp');
    g.advanceTo('postcombatMain');
    g.act(0).playLand('Swamp');
    g.expect.zone('Swamp', 'battlefield');
  });

  test('declining the payment exiles nothing', () => {
    const g = hit(BEARS, false);
    g.expect.zone(BEARS, 'library');
  });
});

describe.each([2, 3] as const)('Intet leaving the battlefield with %i seats', (seats) => {
  const build = () => {
    let b = scenario({ seats })
      .define(INTET)
      .seat(0)
      .library(BEARS, ...FILLER)
      .hand('Murder')
      .battlefield(INTET.name, ...LANDS, 'Swamp', 'Swamp', 'Swamp');
    for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  const toTrigger = () => {
    const g = build();
    attackSeat1(g, INTET.name);
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    return g;
  };

  test('after it left, the card cannot be cast any more', () => {
    const g = toTrigger();
    g.act(0).accept();
    if (g.state.pending?.kind === 'payMana') g.act(0).payAuto();
    g.passAll();
    g.advanceTo('postcombatMain');
    g.expect.legal(0, { cast: BEARS, alternative: 'free' });
    g.act(0).cast('Murder', { targets: [INTET.name], pay: true });
    g.passAll();
    g.expect.zone(INTET.name, 'graveyard');
    g.expect.illegal(0, { cast: BEARS, alternative: 'free' });
    expect(exiled(g)?.lookers).toEqual([0]);
  });
});

describe.each([2, 3] as const)('Taigam with %i seats', (seats) => {
  const build = () => {
    let b = scenario({ seats })
      .define(TAIGAM)
      .seat(0)
      .library(...FILLER)
      .hand(BOLT)
      .battlefield(TAIGAM.name, ...LANDS);
    for (let s = 1; s < seats; s += 1) {
      b = b
        .seat(s as 1 | 2)
        .library(...FILLER)
        .hand(COUNTER)
        .battlefield('Island', 'Island');
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('a spell cast before Taigam attacked gains no rebound', () => {
    const g = build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.zone(BOLT, 'graveyard');
  });

  test('after attacking, an instant gains rebound and cannot be countered', () => {
    const g = build();
    attackSeat1(g, TAIGAM.name);
    g.passAll();
    g.advanceTo('postcombatMain');
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast(COUNTER, { targets: [BOLT], pay: true });
    g.passAll();
    g.expect.zone(BOLT, 'exile');
    g.expect.life(1, 40 - 3 - 3);
    g.expect.invariants();
  });
});

test('Intet gone before the trigger resolves: the card is exiled and looked at, never castable (CR 611.2b)', () => {
  const g = scenario({ seats: 2 })
    .define(INTET)
    .seat(0)
    .library(BEARS, ...FILLER)
    .hand('Murder')
    .battlefield(INTET.name, ...LANDS, 'Swamp', 'Swamp', 'Swamp')
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  attackSeat1(g, INTET.name);
  g.advanceTo('combatDamage');
  g.act(0).cast('Murder', { targets: [INTET.name], pay: true });
  g.passAll();
  g.expect.zone(INTET.name, 'graveyard');
  g.act(0).accept();
  if (g.state.pending?.kind === 'payMana') g.act(0).payAuto();
  g.passAll();
  expect(exiled(g)?.lookers).toEqual([0]);
  g.advanceTo('postcombatMain');
  g.expect.illegal(0, { cast: BEARS, alternative: 'free' });
});

test('Taigam makes Dragon spells uncounterable and leaves other creature spells alone (CR 101.2)', () => {
  for (const [spell, countered] of [
    [SPELLBOUND.name, false],
    [BEARS, true],
  ] as const) {
    const g = scenario({ seats: 2 })
      .define(TAIGAM)
      .define(SPELLBOUND)
      .seat(0)
      .library(...FILLER)
      .hand(spell)
      .battlefield(TAIGAM.name, ...LANDS, 'Mountain', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .hand(COUNTER)
      .battlefield('Island', 'Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(spell, { pay: true });
    g.act(0).pass();
    g.act(1).cast(COUNTER, { targets: [spell], pay: true });
    g.passAll();
    g.expect.zone(spell, countered ? 'graveyard' : 'battlefield');
  }
});

describe.each([2, 3] as const)('Spellbound Dragon with %i seats', (seats) => {
  const build = (top: string, hand: readonly string[]) => {
    let b = scenario({ seats })
      .define(SPELLBOUND)
      .seat(0)
      .library(top, ...FILLER)
      .hand(...hand)
      .battlefield(SPELLBOUND.name);
    for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test("it gets +X/+0 for the discarded card's mana value", () => {
    const g = build('Mountain', ['Serra Angel', BEARS]);
    attackSeat1(g, SPELLBOUND.name);
    g.passAll();
    g.act(0).chooseCards('Serra Angel');
    g.passAll();
    g.expect.zone('Serra Angel', 'graveyard');
    g.expect.pt(SPELLBOUND.name, 8, 5);
    g.expect.invariants();
  });

  test('the drawn card may be the one discarded, and a land gives nothing', () => {
    const g = build('Serra Angel', []);
    attackSeat1(g, SPELLBOUND.name);
    g.passAll();
    if (g.state.pending?.kind === 'chooseCards') g.act(0).chooseCards('Serra Angel');
    g.passAll();
    g.expect.pt(SPELLBOUND.name, 8, 5);
    const h = build('Mountain', []);
    attackSeat1(h, SPELLBOUND.name);
    h.passAll();
    if (h.state.pending?.kind === 'chooseCards') h.act(0).chooseCards('Mountain');
    h.passAll();
    h.expect.pt(SPELLBOUND.name, 3, 5);
  });
});
