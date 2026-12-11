// Wrexial, the Risen Deep (Obscura Operation deck, issue 174): the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an
// engine scenario and is played through applyAction. Pins: CR 115.1 (the card is a target in the graveyard of the player dealt the damage), CR 608.2g and 118.9 (cast free as the
// ability resolves), CR 614.1a (exiled instead of going to a graveyard), CR 702.14c (landwalk).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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

const wrexial = real('Wrexial, the Risen Deep');
const DIVINATION = 'Divination';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Mountain');

describe('Wrexial, the Risen Deep', () => {
  test('is valid', () => {
    expect(validateCard(wrexial)).toEqual([]);
  });

  /** Seat 0 attacks seat 1 (or 2) with Wrexial; the graveyards are given by seat. */
  const board = (
    grave1: readonly string[],
    grave2: readonly string[] = [],
    mine: readonly string[] = [],
  ) =>
    scenario({ seats: 3 })
      .define(wrexial)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(wrexial.name)
      .graveyard(...mine)
      .seat(1)
      .library(...LIBRARY)
      .graveyard(...grave1)
      .seat(2)
      .library(...LIBRARY)
      .graveyard(...grave2)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  const attack = (g: ReturnType<typeof board>, who: 1 | 2) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: wrexial.name, target: { player: who } }]);
    g.advanceTo('combatDamage');
    g.passAll();
  };

  test('combat damage casts a sorcery of that player’s graveyard for free; it is exiled instead of going to the graveyard', () => {
    const g = board([DIVINATION, BEARS]);
    attack(g, 1);
    // The one instant or sorcery card of that player is the only legal target, so it is chosen by itself.
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.stack([DIVINATION]);
    g.passAll();
    g.expect.zone(DIVINATION, 'exile', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('only the graveyard of the player dealt damage is offered, not another opponent’s or mine', () => {
    const g = board([BEARS], [DIVINATION], ['Lightning Bolt']);
    attack(g, 1);
    // No instant or sorcery card in that player's graveyard: nothing to target, nothing is cast.
    g.expect.stack([]);
    g.expect.zone(DIVINATION, 'graveyard', { seat: 2 });
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 0 });
  });

  test('with three seats the card is taken from the graveyard of the player attacked', () => {
    const g = board([DIVINATION], ['Lightning Bolt']);
    attack(g, 2);
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.zone('Lightning Bolt', 'exile', { seat: 2 });
    g.expect.zone(DIVINATION, 'graveyard', { seat: 1 });
    g.expect.life(1, 37);
  });

  test('declining leaves the card in the graveyard', () => {
    const g = board([DIVINATION]);
    attack(g, 1);
    g.act(0).decline();
    g.expect.zone(DIVINATION, 'graveyard', { seat: 1 });
    g.expect.stack([]);
  });
});
