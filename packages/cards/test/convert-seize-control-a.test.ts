// Aethersnatch, Blatant Thievery, Counterflux, Urza's Rage, Awaken the Sky Tyrant and Arjun, the Shifting Flame (issue 229, Seize Control). The REAL Oracle texts (the golden corpus's
// golden.jsonl) go through the grammar with no override and are played at a table of three seats.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const SNATCH = real('Aethersnatch');
const THIEVERY = real('Blatant Thievery');
const FLUX = real('Counterflux');
const RAGE = real("Urza's Rage");
const TYRANT = real('Awaken the Sky Tyrant');
const ARJUN = real('Arjun, the Shifting Flame');
const CARDS = [SNATCH, THIEVERY, FLUX, RAGE, TYRANT, ARJUN];

const BEARS = 'Grizzly Bears';
const LIBRARY = ['Plains', 'Forest', 'Swamp', 'Mountain', 'Plains', 'Forest'];
const table = () => {
  let s = scenario({ seats: 3 });
  for (const card of CARDS) s = s.define(card);
  for (const seat of [0, 1, 2] as const) s = s.seat(seat).library(...LIBRARY);
  return s;
};

test('the cards are valid', () => {
  for (const card of CARDS) expect(validateCard(card)).toEqual([]);
});

describe('the real cards in play', () => {
  test('Blatant Thievery takes one permanent of each opponent', () => {
    const g = table()
      .seat(0)
      .hand(THIEVERY.name)
      .battlefield('Island', { count: 7 })
      .seat(1)
      .battlefield(BEARS)
      .seat(2)
      .battlefield('Forest')
      .at('precombatMain')
      .build();
    g.act(0).cast(THIEVERY.name, {
      targets: [BEARS, { name: 'Forest', zone: 'battlefield', seat: 2 }],
      pay: true,
    });
    g.passAll();
    g.expect.invariants();
    expect(g.state.continuousEffects.flatMap((e) => e.objects)).toHaveLength(2);
  });

  test('Arjun puts the hand on the bottom and draws as many when its controller casts', () => {
    const g = table()
      .seat(0)
      .hand('Lightning Bolt', 'Plains', BEARS)
      .battlefield(ARJUN.name, 'Mountain')
      .at('precombatMain')
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).chooseCards(g.id({ name: 'Plains', zone: 'hand', seat: 0 }), g.id(BEARS));
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(2);
    expect(g.state.seats[1]?.life).toBe(37);
    g.expect.invariants();
  });

  test("Urza's Rage, kicked, deals 10 to a player", () => {
    const g = table()
      .seat(0)
      .hand(RAGE.name)
      .battlefield('Mountain', { count: 12 })
      .at('precombatMain')
      .build();
    g.act(0).cast(RAGE.name, { targets: [{ player: 2 }], kicked: true, pay: true });
    g.passAll();
    expect(g.state.seats[2]?.life).toBe(30);
  });

  test('Awaken the Sky Tyrant makes its Dragon when an opponent damages you', () => {
    const g = table()
      .seat(0)
      .battlefield(TYRANT.name)
      .seat(1)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    expect(g.find({ name: 'Dragon', zone: 'battlefield' })).toHaveLength(1);
    expect(g.find({ name: TYRANT.name, zone: 'graveyard' })).toHaveLength(1);
  });

  test('Aethersnatch takes a spell; an overloaded Counterflux counters it anyway', () => {
    const g = table()
      .seat(0)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .seat(1)
      .hand(SNATCH.name)
      .battlefield('Island', { count: 6 })
      .seat(2)
      .hand(FLUX.name)
      .battlefield('Island', 'Island', 'Island', 'Mountain')
      .at('precombatMain')
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast(SNATCH.name, { targets: ['Lightning Bolt'], pay: true });
    g.act(1).pass();
    g.act(2).cast(FLUX.name, { alternative: 'overload', pay: true });
    g.passAll();
    expect(g.state.seats.map((s) => s.life)).toEqual([40, 40, 40]);
    g.expect.invariants();
  });
});
