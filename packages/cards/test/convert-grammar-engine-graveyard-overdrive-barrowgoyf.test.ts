// The Graveyard Overdrive deck (issue 116), Barrowgoyf: the REAL Oracle text (the corpus's golden.jsonl, taken from the issue) goes through the grammar with no override and is played
// through applyAction. Pins: CR 510.2 / 603.2 (the combat damage trigger), CR 701.17a (Mill), CR 608.2c ("that many" is the damage dealt, "them" the cards the mill moved), CR 608.2d (the
// choices of "you may").
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const NAME = 'Barrowgoyf';
const golden = GOLDEN.find((c) => c.name === NAME);
if (golden === undefined) throw new Error(`${NAME} is not in the golden corpus`);
const imported = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);

const start = () =>
  scenario()
    .seat(0)
    .define(imported.definition)
    .battlefield(NAME)
    .graveyard('Lightning Bolt', 'Forest')
    .library('Island', { label: 'a' })
    .library('Grizzly Bears', { label: 'b' })
    .library('Mountain', { label: 'c' })
    .seat(1)
    .library('Plains', 'Plains', 'Plains')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

const zone = (g: ReturnType<typeof start>, name: 'hand' | 'graveyard' | 'library') =>
  (g.state.seats[0]?.[name] ?? []).map((id) => {
    const obj = g.state.objects[id];
    const card = obj?.card == null ? undefined : g.state.cards[obj.card];
    return card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
  });

describe('Barrowgoyf: the combat damage dealt is how many cards are milled', () => {
  test('it is supported', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
  });

  test('2 damage mills 2 and the creature card among them goes to the hand', () => {
    const g = start();
    g.expect.pt(NAME, 2, 3);
    g.advanceTo('declareAttackers');
    g.act(0).attack([NAME]);
    g.advanceTo('combatDamage');
    g.expect.life(1, 38);
    g.passAll();
    while (g.state.pending?.kind === 'confirmOptional') g.act(0).accept();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('b');
    expect(zone(g, 'hand')).toEqual(['Grizzly Bears']);
    expect(zone(g, 'graveyard')).toContain('Island');
    expect(zone(g, 'library')).toEqual(['Mountain']);
    g.expect.invariants();
  });

  test('declining the mill takes nothing', () => {
    const g = start();
    g.advanceTo('declareAttackers');
    g.act(0).attack([NAME]);
    g.advanceTo('combatDamage');
    if (g.state.pending?.kind === 'confirmOptional') g.act(0).decline();
    expect(zone(g, 'hand')).toEqual([]);
    expect(zone(g, 'library')).toHaveLength(3);
  });
});
