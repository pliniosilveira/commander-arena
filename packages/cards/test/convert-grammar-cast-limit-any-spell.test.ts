// "Each player can't cast more than one spell each turn." (Archon of Emeria, Rule of Law, Eidolon of Rhetoric, High Noon, Arcane Laboratory; CR 101.2, 601.2, 604.1): the engine's
// `castLimitPerTurn` with no card type, so every spell counts. SYNTHETIC names; the Oracle wording is that of reports/families.json. Played through applyAction.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import type { ImportedCard } from '../src/index';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const parse = (name: string, typeLine: string, text: string, manaCost: string): ImportedCard =>
  parseOnly(syntheticCard({ name, typeLine, oracleText: text, manaCost, colors: ['W'] }));

const supported = (imported: ImportedCard): CardDefinition => {
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.reasons).toEqual([]);
  expect(imported.support.status).toBe('supported');
  expect(validateCard(imported.definition)).toEqual([]);
  return imported.definition;
};

const LAW = supported(
  parse(
    'SYNTHETIC Rule Keeper',
    'Enchantment',
    "Each player can't cast more than one spell each turn.",
    '{1}{W}',
  ),
);
const FILLER = Array.from({ length: 12 }, () => 'Island');
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';

describe('the grammar reads the line', () => {
  test('it is the static castLimitPerTurn with no card type', () => {
    const { abilities, unparsed } = readAll(
      "Each player can't cast more than one spell each turn.",
      'enchantment',
    );
    expect(unparsed).toEqual([]);
    expect(abilities[0]).toEqual({
      kind: 'static',
      static: { kind: 'castLimitPerTurn', max: 1 },
    });
  });

  test.each([
    "Each player can't cast more than one spell each turn",
    "Each player can't cast more than two spells each turn.",
    "Each player can't cast more than one spell each combat.",
    "Each opponent can't cast more than one spell each turn.",
    "Each player can't cast more than one spell each turn and you draw a card.",
  ])('%s stays unread', (text) => {
    dropped(text, 'enchantment');
  });
});

describe('the rule in play', () => {
  test('the first spell is cast, the second is not, whatever its type', () => {
    const g = scenario()
      .define(LAW)
      .seat(0)
      .battlefield(LAW.name, 'Mountain', 'Mountain', 'Forest', 'Forest')
      .hand(BOLT, BEARS)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.illegal(0, { cast: BOLT });
  });

  test('every player counts on their own', () => {
    const g = scenario()
      .define(LAW)
      .seat(0)
      .battlefield(LAW.name, 'Mountain', 'Mountain')
      .hand(BOLT, BOLT)
      .library(...FILLER)
      .seat(1)
      .battlefield('Mountain')
      .hand(BOLT)
      .library(...FILLER)
      .build();
    g.act(0).cast(`${BOLT}[0]`, { targets: [{ player: 1 }], pay: true });
    g.expect.illegal(0, { cast: BOLT });
    g.pass(0);
    g.expect.legal(1, { cast: BOLT });
  });
});
