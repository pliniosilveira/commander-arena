// Judith deck (issue 948), mana group: the REAL Oracle text of Avatar Roku, Firebender and Rowan, Scion of War (the corpus's golden.jsonl) goes through the grammar with no
// override, is defined in an engine scenario and is played through applyAction.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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

describe('Avatar Roku, Firebender: six {R} whenever a player attacks, kept until end of combat (CR 500.5a, 106.4)', () => {
  const ROKU = 'Avatar Roku, Firebender';
  const roku = real(ROKU);

  const board = (active: 0 | 1 | 2) =>
    scenario({ seats: 3 })
      .define(roku)
      .seat(0)
      .battlefield(ROKU, 'Grizzly Bears')
      .library('Island')
      .seat(1)
      .battlefield('Llanowar Elves')
      .library('Island')
      .seat(2)
      .library('Island')
      .at('precombatMain', { active })
      .build();

  test('is valid', () => {
    expect(validateCard(roku)).toEqual([]);
  });

  test('its controller attacking adds six {R} that last through the steps of combat only', () => {
    const g = board(0);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'Grizzly Bears', target: { player: 1 } }]);
    g.passAll();
    g.expect.pool(0, { R: 6 });
    g.advanceTo('combatDamage');
    g.expect.pool(0, { R: 6 });
    g.advanceTo('postcombatMain');
    g.expect.pool(0, {});
    g.expect.invariants();
  });

  test('another player attacking adds the mana for the controller of Roku, not for the attacker', () => {
    const g = board(1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).declareAttackers([{ attacker: 'Llanowar Elves', target: { player: 2 } }]);
    g.passAll();
    g.expect.pool(0, { R: 6 });
    g.expect.pool(1, {});
    g.advanceTo('combatDamage');
    g.expect.pool(0, { R: 6 });
    g.advanceTo('postcombatMain');
    g.expect.pool(0, {});
    g.expect.invariants();
  });
});

describe('Rowan, Scion of War: black and/or red spells cost the life lost this turn less (CR 601.2f, 118.7a)', () => {
  const ROWAN = 'Rowan, Scion of War';
  const rowan = real(ROWAN);
  const board = (active: 0 | 1 = 0) =>
    scenario()
      .define(rowan)
      .seat(0)
      .battlefield(ROWAN, 'Mountain', 'Mountain', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Island')
      .hand('Yargle, Glutton of Urborg', 'Divination', 'Lightning Bolt')
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains')
      .at('precombatMain', { active })
      .build();

  test('is valid', () => {
    expect(validateCard(rowan)).toEqual([]);
  });

  const tappedLands = (g: ReturnType<typeof board>) =>
    Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.tapped && o.id !== g.id(ROWAN),
    ).length;

  test('a black spell costs the life lost this turn less, in generic mana only', () => {
    const g = board();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
    g.act(0).activate(ROWAN);
    g.passAll();
    g.act(0).cast('Yargle, Glutton of Urborg', { pay: true });
    // Bolt {R} and Yargle {4}{B} less 3: three lands in all.
    expect(tappedLands(g)).toBe(3);
    g.expect.invariants();
  });

  test('a spell that is neither black nor red is not reduced', () => {
    const g = board();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.act(0).activate(ROWAN);
    g.passAll();
    g.act(0).cast('Divination', { pay: true });
    // Bolt {R} and Divination {2}{U} in full: four lands.
    expect(tappedLands(g)).toBe(4);
  });

  test('X is worked out once, as the ability resolves: life lost afterwards does not raise it', () => {
    const g = board();
    g.act(0).activate(ROWAN);
    g.passAll();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
    g.act(0).cast('Yargle, Glutton of Urborg', { pay: true });
    // X was 0 as the ability resolved: Bolt {R} and Yargle {4}{B} in full are six lands.
    expect(tappedLands(g)).toBe(6);
    g.expect.pool(0, {});
  });

  test('activate only as a sorcery: not on an opponent turn', () => {
    const g = board(1);
    expect(() => g.act(0).activate(ROWAN)).toThrow();
  });
});
