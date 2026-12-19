// Kellan, the Kid deck (issue 1148), the cards read by grammar over existing primitives: the REAL Oracle text of the golden corpus goes through the grammar with no override, is
// defined in an engine scenario and is played through applyAction.
// Pins: CR 608.2c (a trailing "if" is checked as the instruction comes up: Plan the Heist surveils only with an empty hand, and draws either way).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

type Game = ReturnType<ReturnType<typeof scenario>['build']>;
const inZone = (g: Game, zone: string, seat: number) =>
  Object.values(g.state.objects).filter((o) => o.zone === zone && o.owner === seat);

const LIBRARY = Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? 'Island' : 'Forest'));

describe('Plan the Heist: surveil 3 if you have no cards in hand, then draw three cards', () => {
  const HEIST = real('Plan the Heist');
  const game = (extra: readonly string[]) =>
    scenario()
      .define(HEIST)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Island', 'Island', 'Island', 'Island')
      .hand(HEIST.name, ...extra)
      .seat(1)
      .library(...LIBRARY)
      .build();

  test('with no other card in hand it surveils 3 as it resolves, then draws three', () => {
    const g = game([]);
    g.advanceTo('precombatMain');
    g.act(0).cast(HEIST.name).pay();
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('arrangeCards');
    if (d?.kind !== 'arrangeCards') return;
    expect(d.cards).toHaveLength(3);
    const [first, ...rest] = d.cards;
    g.choose({ kind: 'arrangeCards', top: rest, other: first === undefined ? [] : [first] });
    expect(g.find({ name: HEIST.name, zone: 'graveyard' })).toHaveLength(1);
    expect(inZone(g, 'graveyard', 0)).toHaveLength(2);
    expect(inZone(g, 'hand', 0)).toHaveLength(3);
    g.expect.invariants();
  });

  test('with a card in hand it does not surveil and still draws three', () => {
    const g = game(['Forest']);
    g.advanceTo('precombatMain');
    g.act(0).cast(HEIST.name).pay();
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.events.some((e) => e.kind === 'surveilled')).toBe(false);
    expect(inZone(g, 'hand', 0)).toHaveLength(4);
    g.expect.invariants();
  });
});
