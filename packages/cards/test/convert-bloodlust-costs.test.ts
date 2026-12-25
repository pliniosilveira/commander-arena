// Blood Tribute, Skeletal Scrying and Vein Drinker (issue 217, Vampiric Bloodlust). The REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no override and are
// played. Pins: CR 702.33a, 118.3, 701.26a (a kicker that taps), CR 107.3a, 601.2b (X graveyard cards as an additional cost), CR 119.3 and 107.1a (half a life total), CR 120.3
// (damage back and forth); the 2008 rulings of Vein Drinker and the 2009 ruling of Blood Tribute.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { getLegalActions, validateCard } from '@commander-arena/engine';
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

const TRIBUTE = real('Blood Tribute');
const SCRYING = real('Skeletal Scrying');
const DRINKER = real('Vein Drinker');

const SWAMPS = ['Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp'];
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains'];

const base = () => {
  let s = scenario({ seats: 3 });
  for (const card of [TRIBUTE, SCRYING, DRINKER]) s = s.define(card);
  return s;
};

test('the cards are valid', () => {
  for (const card of [TRIBUTE, SCRYING, DRINKER]) expect(validateCard(card)).toEqual([]);
});

describe('Blood Tribute (a kicker that taps a Vampire)', () => {
  const game = (vampire: boolean, life = 21) => {
    let s = base()
      .seat(0)
      .hand(TRIBUTE.name)
      .library(...LIBRARY)
      .battlefield(...SWAMPS);
    if (vampire) s = s.battlefield(DRINKER.name);
    return s
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .life(life)
      .build();
  };

  test('kicked: the Vampire is tapped, half rounded up is lost and gained', () => {
    const g = game(true);
    g.act(0).cast(TRIBUTE.name, { kicked: true, targets: [{ player: 2 }], pay: true });
    expect(g.find({ name: DRINKER.name })[0]?.tapped).toBe(true);
    g.passAll();
    g.expect.life(2, 10);
    g.expect.life(1, 40);
    g.expect.life(0, 51);
    g.expect.invariants();
  });

  test('declined: nothing is tapped and nothing gained', () => {
    const g = game(true);
    g.act(0).cast(TRIBUTE.name, { kicked: false, targets: [{ player: 2 }], pay: true });
    expect(g.find({ name: DRINKER.name })[0]?.tapped).toBe(false);
    g.passAll();
    g.expect.life(2, 10);
    g.expect.life(0, 40);
  });

  test('without an untapped Vampire the kicker is not offered (CR 118.3)', () => {
    const g = game(false);
    g.act(0).cast(TRIBUTE.name, { targets: [{ player: 1 }] });
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
  });
});

describe('Skeletal Scrying (exile X cards from your graveyard)', () => {
  const game = (graveyard: number) =>
    base()
      .seat(0)
      .hand(SCRYING.name)
      .library(...LIBRARY)
      .battlefield(...SWAMPS)
      .graveyard(...Array<string>(graveyard).fill('Plains'))
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .build();

  test('X cards are exiled, X are drawn and X life is lost', () => {
    const g = game(3);
    g.act(0).cast(SCRYING.name, { x: 2 });
    g.act(0).payAuto();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    expect(d).toMatchObject({ purpose: 'exile', min: 2, max: 2 });
    g.act(0).chooseCards(...d.legal.slice(0, 2));
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.life(0, 38);
    g.expect.zone('Plains', 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('X is no larger than the graveyard holds (CR 118.3)', () => {
    const g = game(2);
    g.act(0).cast(SCRYING.name);
    const d = g.state.pending;
    if (d?.kind !== 'chooseX') throw new Error(`expected chooseX, got ${d?.kind}`);
    expect(d.max).toBe(2);
  });

  test('with an empty graveyard it is castable only with X 0', () => {
    const g = game(0);
    expect(getLegalActions(g.state, 0).some((a) => a.kind === 'castSpell')).toBe(true);
    g.act(0).cast(SCRYING.name, { x: 0, pay: true });
    g.passAll();
    g.expect.handSize(0, 0);
    g.expect.life(0, 40);
  });
});

describe('Vein Drinker (damage both ways and a counter)', () => {
  const game = (creature: string) =>
    base()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(DRINKER.name)
      .battlefield('Mountain')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .battlefield(creature)
      .build();

  test('each deals damage equal to its power to the other, and the death gives a counter', () => {
    const g = game('Grizzly Bears');
    g.act(0).activate(DRINKER.name, { targets: ['Grizzly Bears'] });
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 2 });
    const drinker = g.find({ name: DRINKER.name })[0];
    expect(drinker?.damage).toBe(2);
    expect(drinker?.counters['+1/+1']).toBe(1);
    g.expect.invariants();
  });

  test('a Drinker that left before resolution still deals its last power, and takes none (ruling 2008-10-01)', () => {
    const g = base()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(DRINKER.name)
      .battlefield('Mountain')
      .hand('Unsummon')
      .battlefield('Island')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears')
      .build();
    g.act(0).activate(DRINKER.name, { targets: ['Grizzly Bears'] });
    g.act(0).payAuto();
    g.act(0).cast('Unsummon', { targets: [DRINKER.name], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 2 });
    g.expect.zone(DRINKER.name, 'hand', { seat: 0 });
  });
});
