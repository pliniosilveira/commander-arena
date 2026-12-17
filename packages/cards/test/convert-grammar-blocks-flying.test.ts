// "Whenever ~ blocks a creature with flying, ~ gets +2/+0 until end of turn" and "... without flying" (Snarespinner, Ezuri's Archers, Skystinger, Crimson Roc and the cards like them;
// CR 509.3b, 702.9a): the engine's `blocks` trigger with `blocksCreature` and a `blockedFilter`. SYNTHETIC cards; the Oracle wording is that of reports/families.json.
// Played through applyAction.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import type { ImportedCard } from '../src/index';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped } from './parser-p5-helpers';

const parse = (name: string, text: string, power = '2'): ImportedCard =>
  parseOnly(
    syntheticCard({
      name,
      typeLine: 'Creature — Spider',
      oracleText: text.replaceAll('~', name),
      manaCost: '{1}{G}',
      colors: ['G'],
      power,
      toughness: '3',
    }),
  );

const supported = (imported: ImportedCard): CardDefinition => {
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.reasons).toEqual([]);
  expect(imported.support.status).toBe('supported');
  expect(validateCard(imported.definition)).toEqual([]);
  return imported.definition;
};

const WITH = supported(
  parse(
    'SYNTHETIC Web Spider',
    'Reach\nWhenever ~ blocks a creature with flying, ~ gets +2/+0 until end of turn.',
  ),
);
const WITHOUT = supported(
  parse(
    'SYNTHETIC Ground Roc',
    'Flying\nWhenever ~ blocks a creature without flying, ~ gets +1/+0 until end of turn.',
  ),
);
const FLYER = supported(parse('SYNTHETIC Flyer', 'Flying'));
const WALKER = supported(parse('SYNTHETIC Walker', ''));

describe('the grammar reads the text', () => {
  test('the trigger is a blocks trigger with a filter on the creature blocked', () => {
    expect(JSON.stringify(WITH.faces[0])).toContain(
      '"blockedFilter":{"types":["creature"],"keywords":["flying"]}',
    );
    expect(JSON.stringify(WITHOUT.faces[0])).toContain('"notKeywords":["flying"]');
  });

  test.each([
    'Whenever ~ blocks a creature with first strike, ~ gets +2/+0 until end of turn.',
    'Whenever ~ blocks a creature with flying or reach, ~ gets +2/+0 until end of turn.',
  ])('%s stays unread', (text) => {
    dropped(text, 'creature');
  });
});

function block(defender: CardDefinition, attacker: CardDefinition) {
  const g = scenario()
    .define(defender)
    .define(attacker)
    .seat(0)
    .battlefield(attacker.name)
    .library('Island', { count: 4 })
    .seat(1)
    .battlefield(defender.name)
    .library('Island', { count: 4 })
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers');
  g.act(0).attack(attacker.name);
  g.advanceTo('declareBlockers');
  g.act(1).declareBlockers([{ blocker: defender.name, attacker: attacker.name }]);
  g.passAll();
  return g;
}

describe('the trigger in play', () => {
  test('blocking a creature with flying triggers it', () => {
    const g = block(WITH, FLYER);
    g.expect.pt(WITH.name, 4, 3);
    g.expect.invariants();
  });

  test('blocking a creature without flying does not trigger it', () => {
    const g = block(WITH, WALKER);
    g.expect.pt(WITH.name, 2, 3);
  });

  test('"without flying" triggers on a ground creature only', () => {
    block(WITHOUT, WALKER).expect.pt(WITHOUT.name, 3, 3);
    block(WITHOUT, FLYER).expect.pt(WITHOUT.name, 2, 3);
  });
});
