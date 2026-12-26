// Deadeye Navigator (top 1,500, group 6), the real card of the golden corpus: soulbond (CR 702.95) gives each of the two paired creatures an activated ability that exiles it and
// returns it (CR 400.7). The other cards are SYNTHETIC. Three seats.
import { readFileSync } from 'node:fs';
import { getLegalActions, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const found = GOLDEN.find((c) => c.name === 'Deadeye Navigator');
if (found === undefined) throw new Error('not in the golden corpus');
const deadeye = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
const DEADEYE = deadeye.definition.name;

const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{0}',
  power: '2',
  toughness: '2',
});

/** Deadeye is on the battlefield, a creature is cast and paired with it. */
function paired() {
  const b = scenario({ seats: 3 });
  b.define(deadeye.definition);
  b.define(bear);
  b.seat(0)
    .battlefield(DEADEYE)
    .battlefield('Island', { count: 4 })
    .hand(bear.name)
    .library('Island');
  b.seat(1).library('Island');
  b.seat(2).library('Island');
  const g = b.at('precombatMain', { active: 0 }).build();
  g.act(0).cast(bear.name).pay();
  g.passAll();
  g.expect.pending('choosePermanent', 0);
  g.act(0).choosePermanents(bear.name);
  g.passAll();
  return g;
}

const abilitiesOf = (g: ScenarioGame, name: string) => {
  const id = g.object({ name }).id;
  return getLegalActions(g.state, 0).filter((a) => a.kind === 'activate' && a.object === id);
};

describe('Deadeye Navigator', () => {
  test('is supported and valid', () => {
    expect(deadeye.support.unparsed).toEqual([]);
    expect(deadeye.support.status).toBe('supported');
    expect(validateCard(deadeye.definition)).toEqual([]);
  });

  test('both paired creatures have the ability; the one exiled returns and can be paired again', () => {
    const g = paired();
    expect(abilitiesOf(g, DEADEYE)).toHaveLength(1);
    expect(abilitiesOf(g, bear.name)).toHaveLength(1);
    const before = g.object({ name: bear.name }).id;
    g.act(0).activate(bear.name).pay();
    g.passAll();
    g.expect.zone(bear.name, 'battlefield');
    expect(g.object({ name: bear.name }).id).not.toBe(before);
    // The pair broke, and soulbond triggers again as it enters: it may stay unpaired.
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents();
    g.passAll();
    expect(abilitiesOf(g, DEADEYE)).toHaveLength(0);
    expect(abilitiesOf(g, bear.name)).toHaveLength(0);
    g.expect.invariants();
  });

  test('one ability can answer the other: the second exile still happens', () => {
    const g = paired();
    const deadeyeId = g.object({ name: DEADEYE }).id;
    const bearId = g.object({ name: bear.name }).id;
    g.act(0).activate(bear.name).pay();
    g.act(0).activate(DEADEYE).pay();
    g.passAll();
    for (let i = 0; i < 3 && g.state.pending?.kind === 'choosePermanent'; i += 1) {
      g.act(0).choosePermanents();
      g.passAll();
    }
    expect(g.object({ name: DEADEYE }).id).not.toBe(deadeyeId);
    expect(g.object({ name: bear.name }).id).not.toBe(bearId);
  });
});
