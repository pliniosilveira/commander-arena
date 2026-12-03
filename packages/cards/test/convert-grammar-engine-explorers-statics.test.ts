// The Explorers of the Deep deck, static abilities: the REAL Oracle text of its cards (the corpus's golden.jsonl) goes through the grammar with no override, is defined in an engine
// scenario and is played through applyAction. Pins: CR 611.2b (a duration "for as long as it has a counter" ends for good), CR 122.1 (counters), CR 205.1b, CR 305.6 (basic land types),
// CR 613.1d (layer 4), CR 508.1 and 603.2 (an attack trigger), CR 702.81a (Retrace), CR 109.1 and 611.3a (a condition on the permanents of the controller).
import { readFileSync } from 'node:fs';
import { type CardDefinition, getLegalActions, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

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
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const MERFOLK = parsed('SYNTHETIC Plain Merfolk', 'Creature — Merfolk Wizard', '', {
  manaCost: '{1}{U}',
  power: '1',
  toughness: '1',
  colors: ['U'],
});
const LIBRARY = Array.from({ length: 6 }, () => 'Swamp');

describe('Xolatoyac, the Smiling Flood', () => {
  const flood = real('Xolatoyac, the Smiling Flood');

  const board = () =>
    scenario()
      .define(flood)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(flood.name)
      .battlefield('Forest')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Mountain')
      .at('precombatMain', { active: 0 })
      .build();

  test('whenever it attacks, the target land gets a flood counter and is an Island in addition to its other types', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack([flood.name]);
    g.act(0).chooseTargets('Forest');
    g.passAll();
    g.expect.counters('Forest', { flood: 1 });
    g.expect.derived('Forest', { subtypes: ['Forest', 'Island'] });
    // CR 305.6: an Island has the intrinsic "{T}: Add {U}" as well as its Forest ability.
    g.act(0).tapForMana('Forest', { ability: 1 });
    g.expect.pool(0, { U: 1 });
    g.expect.invariants();
  });

  test('a land of another player can be the target too', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack([flood.name]);
    g.act(0).chooseTargets('Mountain');
    g.passAll();
    g.expect.derived('Mountain', { subtypes: ['Mountain', 'Island'] });
  });

  test('it enters: the same ability', () => {
    const g = scenario()
      .define(flood)
      .seat(0)
      .library(...LIBRARY)
      .hand(flood.name)
      .battlefield('Forest')
      .pool('GGGGUU')
      .at('precombatMain', { active: 0 })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Mountain')
      .build();
    g.act(0).cast(flood.name, { pay: true });
    g.pass();
    g.pass();
    g.act(0).chooseTargets('Forest');
    g.passAll();
    g.expect.derived('Forest', { subtypes: ['Forest', 'Island'] });
  });
});

describe('Svyelun of Sea and Sky', () => {
  const svyelun = real('Svyelun of Sea and Sky');

  const keywords = (count: number) => {
    let b = scenario().define(svyelun).define(MERFOLK).seat(0).battlefield(svyelun.name);
    if (count > 0) b = b.battlefield(MERFOLK.name, { count });
    const g = b.seat(1).build();
    return g.view(0).battlefield.find((o) => o.name === svyelun.name)?.keywords ?? [];
  };

  test('with two other Merfolk it is indestructible, with one it is not', () => {
    expect(keywords(2)).toContain('indestructible');
    expect(keywords(1)).not.toContain('indestructible');
  });
});

describe('Deeproot Historian', () => {
  const historian = real('Deeproot Historian');

  const retraceOptions = (withHistorian: boolean) => {
    let b = scenario()
      .define(MERFOLK)
      .seat(0)
      .graveyard(MERFOLK.name, 'Grizzly Bears')
      .hand('Forest')
      .battlefield('Island', { count: 4 })
      .library(...LIBRARY);
    if (withHistorian) b = b.define(historian).battlefield(historian.name);
    const g = b
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    return getLegalActions(g.state, 0).filter(
      (a) => a.kind === 'castSpell' && a.alternative === 'retrace',
    );
  };

  test('a Merfolk card in the graveyard can be cast with retrace, a Bear card cannot', () => {
    expect(retraceOptions(true)).toHaveLength(1);
    expect(retraceOptions(false)).toEqual([]);
  });
});
