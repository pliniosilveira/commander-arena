// Sudden Reclamation (issue 911, Meren deck): "Mill four cards, then return a creature card and a land card from your graveyard to your hand." The REAL Oracle text (golden.jsonl)
// goes through the grammar and is played through applyAction. Pins: CR 701.17a (mill), 608.2c and 608.2d (the choices are made as it resolves, in the order written, not targets),
// 404.1 (graveyard). Scryfall rulings: a card of each kind is chosen as the spell resolves; with no land card the creature card is still returned, and the reverse.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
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

describe('Sudden Reclamation', () => {
  test('is supported from its real text', () => {
    expect(real('Sudden Reclamation').name).toBe('Sudden Reclamation');
  });

  const sudden = real('Sudden Reclamation');
  const FILL = Array.from({ length: 12 }, () => 'Plains');
  const board = (top: readonly string[], graveyard: readonly string[] = []) => {
    const b = scenario()
      .define(sudden)
      .seat(0)
      .hand(sudden.name)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest');
    for (const name of graveyard) b.graveyard(name, { label: `g-${name}` });
    for (const [i, name] of top.entries()) b.library(name, { label: `t${i}` });
    b.library(...FILL);
    return b
      .seat(1)
      .library(...FILL)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  };
  const cast = (g: ReturnType<typeof board>) => {
    g.act(0).cast(sudden.name, { pay: true });
    g.passAll();
  };

  test('the player chooses a creature card then a land card, each from the whole graveyard, and both go to the hand', () => {
    const g = board(
      ['Grizzly Bears', 'Giant Spider', 'Forest', 'Island'],
      ['Serra Angel', 'Swamp'],
    );
    cast(g);
    const first = g.state.pending;
    expect(first?.kind).toBe('chooseCards');
    if (first?.kind !== 'chooseCards') return;
    // Three creature cards (one from before, two milled): only creature cards are offered.
    expect(first.legal).toHaveLength(3);
    g.act(0).chooseCards('t1');
    const second = g.state.pending;
    expect(second?.kind).toBe('chooseCards');
    if (second?.kind !== 'chooseCards') return;
    // Three land cards (Swamp from before, Forest and Island milled).
    expect(second.legal).toHaveLength(3);
    g.act(0).chooseCards('t3');
    g.expect.zone('Giant Spider', 'hand', { seat: 0, count: 1 });
    g.expect.zone('Island', 'hand', { seat: 0, count: 1 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.handSize(0, 2);
    g.expect.invariants();
  });

  test('with no land card in the graveyard the creature card is still returned', () => {
    const g = board(['Grizzly Bears', 'Giant Spider', 'Lightning Bolt', 'Lightning Bolt']);
    cast(g);
    g.act(0).chooseCards('t0');
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0, count: 1 });
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('with no creature card in the graveyard the land card is still returned', () => {
    const g = board(['Forest', 'Island', 'Lightning Bolt', 'Lightning Bolt']);
    cast(g);
    g.act(0).chooseCards('t1');
    g.expect.zone('Island', 'hand', { seat: 0, count: 1 });
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('the spell does not target', () => {
    expect(JSON.stringify(sudden.faces[0]?.spell)).not.toContain('"target"');
  });
});
