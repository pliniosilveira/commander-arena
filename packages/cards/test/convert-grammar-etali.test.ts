// Etali, Primal Conqueror // Etali, Primal Sickness. The REAL Oracle text (the golden corpus's golden.jsonl) goes through the grammar as a card with no override and is played through
// applyAction. Pins: CR 701.13 and 101.4 (each player, in turn order, exiles from their own library until a nonland card), CR 608.2g and 118.9 (any number of the nonland cards exiled
// this way are cast without paying their mana costs, whoever owns them), CR 122.1 and 120.3 (the back face: as many poison counters as the combat damage it dealt), CR 704.5c.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const ETALI = real('Etali, Primal Conqueror // Etali, Primal Sickness');
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const FILLER = Array.from({ length: 20 }, () => 'Plains');

describe('Etali, Primal Conqueror: each player exiles until a nonland card; cast any number of them free', () => {
  const table = (mine: readonly string[], theirs: readonly string[]) =>
    scenario({ seats: 2 })
      .define(ETALI)
      .seat(0)
      .library(...mine, ...FILLER)
      .hand(ETALI.name)
      .battlefield('Mountain', { count: 7 })
      .seat(1)
      .library(...theirs, ...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  const enter = (g: ReturnType<typeof table>) => {
    g.act(0).cast(ETALI.name, { pay: true });
    g.passAll();
    g.passAll();
  };

  test('the card is valid', () => {
    expect(validateCard(ETALI)).toEqual([]);
  });

  test('both players exile down to a nonland card; only the nonland cards are offered, and both may be cast', () => {
    const g = table(['Forest', BEARS], ['Island', 'Island', SPIDER]);
    enter(g);
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.zone('Island', 'exile', { seat: 1, count: 2 });
    const first = g.state.pending;
    if (first?.kind !== 'chooseCards') throw new Error(`expected a choice, got ${first?.kind}`);
    expect(first.legal.slice().sort()).toEqual([g.id(BEARS), g.id(SPIDER)].sort());
    g.act(0).chooseCards({ name: SPIDER, zone: 'exile', seat: 1 });
    const second = g.state.pending;
    if (second?.kind !== 'chooseCards') throw new Error(`expected a choice, got ${second?.kind}`);
    expect(second.legal).toEqual([g.id(BEARS)]);
    g.act(0).chooseCards({ name: BEARS, zone: 'exile', seat: 0 });
    g.passAll();
    g.passAll();
    // The opponent's card is cast by Etali's controller and enters under their control.
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('the controller may cast none: the cards stay in exile', () => {
    const g = table([BEARS], [SPIDER]);
    enter(g);
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone(SPIDER, 'exile', { seat: 1 });
  });
});

describe('Etali, Primal Sickness: combat damage to a player gives them that many poison counters', () => {
  test('an unblocked 11/11 gives eleven poison counters, and the player loses the game', () => {
    const g = scenario({ seats: 3 })
      .define(ETALI)
      .seat(0)
      .library(...FILLER)
      .battlefield(ETALI.name, { face: 1 })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack({ name: ETALI.name, seat: 0 }, { player: 1 });
    g.advanceTo('postcombatMain');
    expect(g.events.filter((e) => e.kind === 'poisonChanged')).not.toHaveLength(0);
    expect(g.state.seats[1]?.poison).toBe(11);
    expect(g.state.seats[1]?.hasLost).toBe(true);
    expect(g.state.seats[2]?.poison).toBe(0);
  });

  test('"twice that many poison counters" is not read', () => {
    expect(
      dropped(
        'Whenever this creature deals combat damage to a player, they get twice that many poison counters.',
        'creature',
      ).text,
    ).toMatch(/twice/);
  });
});
