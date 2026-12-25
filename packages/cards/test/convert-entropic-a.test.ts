// Aeon Chronicler, Burgeoning, Gamekeeper and Thrasios, Triton Hero (issue 223, group A). The REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no
// override; their engine nodes are played in the engine test scenario-entropic-a.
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

const CHRONICLER = real('Aeon Chronicler');
const BURGEONING = real('Burgeoning');
const GAMEKEEPER = real('Gamekeeper');
const THRASIOS = real('Thrasios, Triton Hero');

const json = (card: CardDefinition) => JSON.stringify(card);

describe('Entropic Uprising, group A', () => {
  test('the four cards are valid', () => {
    for (const card of [CHRONICLER, BURGEONING, GAMEKEEPER, THRASIOS]) {
      expect(validateCard(card)).toEqual([]);
    }
  });

  test('the nodes', () => {
    expect(json(CHRONICLER)).toContain('"kind":"suspend","count":"X"');
    expect(json(CHRONICLER)).toContain(
      '"kind":"removesCounterWhileExiled","counter":"time","byAnyone":true',
    );
    expect(json(BURGEONING)).toContain('"kind":"playsCard","landsOnly":true,"who":"opponent"');
    expect(json(GAMEKEEPER)).toContain('"put":"battlefield","rest":"graveyard"');
    expect(json(THRASIOS)).toContain('"tapped":true,"otherwiseTo":"draw"');
  });

  test('Aeon Chronicler is suspended with a chosen X and draws as its counters leave', () => {
    const lands = Array.from({ length: 6 }, () => 'Island');
    const g = scenario({ seats: 3 })
      .define(CHRONICLER)
      .seat(0)
      .hand(CHRONICLER.name)
      .battlefield(...lands)
      .library(...lands)
      .seat(1)
      .library(...lands)
      .seat(2)
      .library(...lands)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).suspend(CHRONICLER.name);
    expect(g.state.pending).toMatchObject({ kind: 'chooseX', min: 1, max: 2 });
    g.act(0).chooseX(2);
    g.act(0).payAuto();
    g.advanceTo('upkeep', { turn: 6 });
    g.passAll();
    g.expect.zone(CHRONICLER.name, 'exile', { seat: 0 });
    expect(g.state.seats[0]?.hand).toHaveLength(1);
  });

  test('Thrasios scries, then draws the nonland card it reveals', () => {
    const g = scenario({ seats: 2 })
      .define(THRASIOS)
      .seat(0)
      .battlefield(THRASIOS.name, 'Island', 'Island', 'Island', 'Island')
      .library('Grizzly Bears', 'Island')
      .seat(1)
      .library('Island', 'Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(THRASIOS.name, { pay: true });
    g.passAll();
    g.act(0).arrange({ top: ['Grizzly Bears'] });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
  });
});
