// Wave of Rats: "Trample / When this creature dies, if it dealt combat damage to a player this turn, return it to the battlefield under its owner's control." through the whole pipeline: what
// it lowers to, the near misses the grammar must drop, and that the engine runs the result (the real card in a three-seat game).
// Pins: CR 510.2, CR 603.4 (intervening "if"), CR 603.10a (a dies ability looks back), CR 400.7, CR 110.2.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';

import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { read, readAll, withoutFeature } from './parser-p5-helpers';

const DIES =
  "When this creature dies, if it dealt combat damage to a player this turn, return it to the battlefield under its owner's control.";

describe('"When this creature dies, if it dealt combat damage to a player this turn, return it ..."', () => {
  test('lowers to a dies trigger with the intervening if on the creature itself', () => {
    const [a] = readAll(DIES, 'creature', ['Rat']).abilities;
    expect(a).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'dies', what: { kind: 'this' } },
      interveningIf: { kind: 'thisDealtCombatDamageToPlayerThisTurn' },
      effect: { kind: 'moveToZone', to: 'battlefield', controller: 'owner' },
    });
  });

  test.each([
    // "it" is another creature than the one the ability belongs to
    "Whenever another creature you control dies, if it dealt combat damage to a player this turn, return it to the battlefield under its owner's control.",
    // not a player
    "When this creature dies, if it dealt combat damage to a creature this turn, return it to the battlefield under its owner's control.",
    // not this turn
    "When this creature dies, if it dealt combat damage to a player, return it to the battlefield under its owner's control.",
  ])('another wording is dropped: %s', (text) => {
    expect(read(text, 'creature', ['Rat']).unparsed.length).toBeGreaterThan(0);
  });

  test('without condition:thisDealtCombatDamageToPlayerThisTurn in the engine the ability is not read', () => {
    expect(
      withoutFeature('condition:thisDealtCombatDamageToPlayerThisTurn', DIES, 'creature').reason,
    ).toBeDefined();
  });
});

describe('the real card in a game', () => {
  const GOLDEN = parseGolden(
    readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
  );
  const card = GOLDEN.find((c) => c.name === 'Wave of Rats');
  if (card === undefined) throw new Error('Wave of Rats is not in the golden corpus');
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  const def: CardDefinition = imported.definition;

  const table = () =>
    scenario({ seats: 3 })
      .define(def)
      .seat(0)
      .battlefield(def.name)
      .battlefield('Mountain')
      .hand('Lightning Bolt')
      .library(...Array.from({ length: 6 }, () => 'Plains'))
      .seat(1)
      .library(...Array.from({ length: 6 }, () => 'Plains'))
      .seat(2)
      .library(...Array.from({ length: 6 }, () => 'Plains'))
      .at('precombatMain', { active: 0 })
      .build();
  const bolt = { name: 'Lightning Bolt', zone: 'hand', nth: 0 } as const;

  test('the card is valid and supported', () => {
    expect(imported.support.status).toBe('supported');
    expect(validateCard(def)).toEqual([]);
  });

  test('it hit a player, then died: it comes back', () => {
    const g = table();
    g.advanceTo('declareAttackers');
    g.act(0).attack([def.name], { player: 2 });
    g.advanceTo('endOfCombat');
    g.act(0).cast(bolt, { targets: [def.name], pay: true });
    g.passAll();
    g.expect.zone(def.name, 'battlefield', { seat: 0 });
  });

  test('it did not hit a player: it stays in the graveyard', () => {
    const g = table();
    g.act(0).cast(bolt, { targets: [def.name], pay: true });
    g.passAll();
    g.expect.zone(def.name, 'graveyard', { seat: 0 });
  });
});
