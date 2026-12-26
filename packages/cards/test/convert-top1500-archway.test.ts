// Arid Archway (top 1,500, group 6), the real card of the golden corpus: the return of a land you control and the surveil for another Desert (CR 608.2c, 400.7). The other cards are
// SYNTHETIC. Three seats.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const found = GOLDEN.find((c) => c.name === 'Arid Archway');
if (found === undefined) throw new Error('not in the golden corpus');
const archway = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
const ARCHWAY = archway.definition.name;

const dunes = parsed('SYNTHETIC Dunes', 'Land — Desert', '{T}: Add {C}.', {});

function table(land: string) {
  const b = scenario({ seats: 3 });
  b.define(archway.definition);
  b.define(dunes);
  b.seat(0).hand(ARCHWAY).battlefield(land).library('Forest', 'Island', 'Island');
  b.seat(1).library('Island');
  b.seat(2).library('Island');
  const g = b.at('precombatMain', { active: 0 }).build();
  g.act(0).playLand(ARCHWAY);
  g.passAll();
  return g;
}

describe('Arid Archway', () => {
  test('is supported and valid', () => {
    expect(archway.support.unparsed).toEqual([]);
    expect(archway.support.status).toBe('supported');
    expect(validateCard(archway.definition)).toEqual([]);
  });

  test('returning another Desert surveils 1', () => {
    const g = table(dunes.name);
    g.act(0).choosePermanents(dunes.name);
    g.expect.zone(dunes.name, 'hand');
    g.expect.pending('arrangeCards', 0);
  });

  test('returning a land that is no Desert does not surveil', () => {
    const g = table('Mountain');
    g.act(0).choosePermanents('Mountain');
    g.passAll();
    g.expect.zone('Mountain', 'hand');
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('returning itself is not another Desert', () => {
    const g = table('Mountain');
    g.act(0).choosePermanents(ARCHWAY);
    g.passAll();
    g.expect.zone(ARCHWAY, 'hand');
    expect(g.state.pending?.kind).toBe('priority');
  });
});
