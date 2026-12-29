// Printed "hexproof from <quality>" (CR 702.11d): hexproof from a color, from monocolored and from multicolored sources, on the
// permanent as a keyword of its own. A spell or ability of an opponent from a source with that quality can't target it; its controller
// and every other source still can. A source's colors are those it has now (CR 105.2): one is monocolored, two or more multicolored (CR 105.2a, 105.2b).
// The cards are real fixtures, and SYNTHETIC Gold Bolt, a red and white instant.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { CardDefinition, Keyword } from '../src/index';
import { createDriver, type ScenarioGame, scenario } from '../src/testing/index';
import { nameOf } from './scenario-names';

const GOLD: CardDefinition = singleFace({
  name: 'SYNTHETIC Gold Bolt',
  manaCost: ['R', 'W'],
  types: ['instant'],
  colors: ['R', 'W'],
  colorIdentity: ['R', 'W'],
  oracleText: 'SYNTHETIC Gold Bolt deals 1 damage to target creature.',
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect: { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
  },
});

/** Whether the first target slot of the spell just cast offers the creature `name`. */
function offers(g: ScenarioGame, name: string): boolean {
  const d = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`expected a targets decision, got ${d?.kind}`);
  const spec = d.specs[0];
  if (!spec) throw new Error('no target slot');
  return spec.legal.some((t) => t.kind === 'object' && nameOf(g, t.id) === name);
}

/** Gives the card definition of `name` a printed keyword (all copies). */
function print(g: ScenarioGame, name: string, keyword: Keyword): ScenarioGame {
  const definitions = g.state.definitions.map((def) =>
    def.name === name
      ? {
          ...def,
          faces: def.faces.map((f) => ({
            ...f,
            abilities: [...f.abilities, { kind: 'keyword' as const, keyword }],
          })),
        }
      : def,
  );
  return createDriver({ ...g.state, definitions });
}

const board = (keyword: Keyword) =>
  print(
    scenario()
      .define(GOLD)
      .seat(0)
      .hand('Lightning Bolt', 'Murder', GOLD.name)
      .battlefield('Mountain', 'Plains', 'Swamp', 'Swamp')
      .battlefield('Llanowar Elves')
      .seat(1)
      .battlefield('Grizzly Bears')
      .build(),
    'Grizzly Bears',
    keyword,
  );

describe('hexproof from a color', () => {
  const g = () => board({ kind: 'hexproofFrom', colors: ['R'] });

  test('a red spell of the opponent cannot target it', () => {
    const game = g();
    game.act(0).cast('Lightning Bolt');
    expect(offers(game, 'Grizzly Bears')).toBe(false);
  });

  test('a black spell can', () => {
    const game = g();
    game.act(0).cast('Murder');
    expect(offers(game, 'Grizzly Bears')).toBe(true);
  });
});

describe('hexproof from monocolored', () => {
  const g = () => board({ kind: 'hexproofFrom', colors: [], monocolored: true });

  test('a monocolored spell cannot target it', () => {
    const game = g();
    game.act(0).cast('Murder');
    expect(offers(game, 'Grizzly Bears')).toBe(false);
  });

  test('a multicolored spell can', () => {
    const game = g();
    game.act(0).cast(GOLD.name);
    expect(offers(game, 'Grizzly Bears')).toBe(true);
  });
});

describe('hexproof from multicolored', () => {
  const g = () => board({ kind: 'hexproofFrom', colors: [], multicolored: true });

  test('a multicolored spell cannot target it', () => {
    const game = g();
    game.act(0).cast(GOLD.name);
    expect(offers(game, 'Grizzly Bears')).toBe(false);
  });

  test('a monocolored spell can', () => {
    const game = g();
    game.act(0).cast('Lightning Bolt');
    expect(offers(game, 'Grizzly Bears')).toBe(true);
  });

  test('its controller can still target it with a multicolored spell', () => {
    const game = print(
      scenario()
        .define(GOLD)
        .seat(0)
        .hand(GOLD.name)
        .battlefield('Mountain', 'Plains')
        .battlefield('Grizzly Bears')
        .seat(1)
        .build(),
      'Grizzly Bears',
      { kind: 'hexproofFrom', colors: [], multicolored: true },
    );
    game.act(0).cast(GOLD.name);
    expect(offers(game, 'Grizzly Bears')).toBe(true);
  });
});
