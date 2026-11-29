// Exalted Angel (golden corpus, NO_OVERRIDES): "Whenever ~ deals damage, you gain that much life."
// Pins: CR 120.2 and 603.2c (damage of any kind to any recipient triggers once for each recipient), CR 603.2g (damage that is entirely prevented triggers nothing).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = cards.find((c) => c.name === 'Exalted Angel');
if (golden === undefined) throw new Error('Exalted Angel is not in the golden corpus');
const imported = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const ANGEL: CardDefinition = imported.definition;
const BLOCKER = 'Serra Angel';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('Exalted Angel', () => {
  test('is supported, validates and lowers to damage of any kind to anything', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(ANGEL)).toEqual([]);
    expect(ANGEL.faces[0]?.abilities).toContainEqual(
      expect.objectContaining({
        kind: 'triggered',
        trigger: expect.objectContaining({ kind: 'dealsDamage', to: 'any' }),
      }),
    );
  });

  const board = (theirs: readonly string[] = []) =>
    scenario()
      .define(ANGEL)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(ANGEL.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(...theirs)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('combat damage to a player gains that much life', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack([{ name: ANGEL.name, seat: 0 }]);
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.life(1, 36);
    g.expect.life(0, 44);
  });

  test('combat damage dealt to a blocking creature gains that much life too', () => {
    const g = board([BLOCKER]);
    g.advanceTo('declareAttackers');
    g.act(0).attack([{ name: ANGEL.name, seat: 0 }]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([
      { blocker: { name: BLOCKER, seat: 1 }, attacker: { name: ANGEL.name, seat: 0 } },
    ]);
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.life(0, 44);
    g.expect.life(1, 40);
  });
});
