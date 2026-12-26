// TARDIS, the real card of the golden corpus, played: "Whenever this Vehicle attacks, if you control a Time Lord, the next spell you cast this turn has cascade and you may planeswalk."
// Pins CR 603.4 (the intervening "if"), 702.122a (Crew), 702.85a (Cascade) and 701.31a (no planeswalking outside a Planechase game). The other cards are SYNTHETIC.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const found = GOLDEN.find((c) => c.name === 'TARDIS');
if (found === undefined) throw new Error('TARDIS is not in the golden corpus');
const TARDIS = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES).definition;

const synthetic = (
  name: string,
  cost: string[],
  types: ('creature' | 'sorcery')[],
  subtypes: string[],
  spell: boolean,
): CardDefinition => ({
  oracleId: `synthetic-${name}`,
  name,
  layout: 'normal',
  faces: [
    {
      name,
      manaCost: cost,
      supertypes: [],
      types,
      subtypes,
      colors: [],
      power: spell ? null : 2,
      toughness: spell ? null : 2,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC',
      abilities: [],
      spell: spell ? { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } } : null,
    },
  ],
  colorIdentity: [],
  support: 'supported',
});

const LORD = synthetic('SYNTHETIC Time Lord', ['2'], ['creature'], ['Time Lord'], false);
const PILOT = synthetic('SYNTHETIC Pilot', ['2'], ['creature'], ['Human'], false);
const BIG = synthetic('SYNTHETIC Three Drop', ['3'], ['sorcery'], [], true);
const CHEAP = synthetic('SYNTHETIC One Drop', ['1'], ['sorcery'], [], true);

function game(crew: string) {
  let b = scenario({ seats: 3 });
  for (const c of [TARDIS, LORD, PILOT, BIG, CHEAP]) b = b.define(c);
  b = b
    .seat(0)
    .hand(BIG.name, BIG.name)
    .battlefield('TARDIS', crew, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island')
    .library(CHEAP.name, 'Island', 'Island');
  for (const seat of [1, 2]) b = b.seat(seat).library('Island', 'Island');
  return b.at('precombatMain', { active: 0 }).build();
}

function crewAndAttack(crew: string) {
  const g = game(crew);
  g.act(0).activate('TARDIS');
  g.passAll();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).attack(['TARDIS'], { player: 2 });
  return g;
}

describe('TARDIS: the next spell has cascade while you control a Time Lord', () => {
  test('the real card is valid', () => {
    expect(validateCard(TARDIS)).toEqual([]);
  });

  test('the next spell cascades, the one after it does not', () => {
    const g = crewAndAttack(LORD.name);
    g.expect.stack(['TARDIS (ability)']);
    g.passAll();
    g.advanceTo('postcombatMain');
    g.act(0).cast(`${BIG.name}[0]`, { pay: true });
    g.expect.stack([`${BIG.name} (ability)`, BIG.name]);
    g.passAll();
    expect(g.state.pending?.kind).toBe('confirmOptional');
    g.act(0).decline();
    g.passAll();
    g.act(0).cast(`${BIG.name}[0]`, { pay: true });
    g.expect.stack([BIG.name]);
    g.expect.invariants();
  });

  test('without a Time Lord nothing triggers', () => {
    const g = crewAndAttack(PILOT.name);
    g.expect.stack([]);
    g.passAll();
    g.advanceTo('postcombatMain');
    g.act(0).cast(`${BIG.name}[0]`, { pay: true });
    g.expect.stack([BIG.name]);
    g.expect.invariants();
  });
});
