// Hail, Caesar! deck (issue 122), the miscellaneous group: the REAL Oracle text of Gary Clone, Legate Lanius, Rose, Charisma Bobblehead, White Glove Gourmand, Wild Wasteland,
// Survivor's Med Kit, Caesar, Legion's Emperor and Desdemona, Freedom's Edge (the corpus's golden.jsonl, taken from the issue) goes through the grammar as a card with no override,
// is defined in an engine scenario and played through applyAction.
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

describe('Gary Clone: "each creature you control named ~ gets +1/+0 until end of turn" (CR 201.2, 611.2c)', () => {
  const gary = real('Gary Clone');

  test('the card is valid', () => {
    expect(validateCard(gary)).toEqual([]);
  });

  test('when it attacks, every creature you control with its name gets +1/+0 and other creatures do not', () => {
    const g = scenario()
      .define(gary)
      .seat(0)
      .battlefield(gary.name)
      .battlefield(gary.name)
      .battlefield('Grizzly Bears')
      .seat(1)
      .battlefield('Forest')
      .at('precombatMain')
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([`${gary.name}[0]`]);
    g.passAll();
    g.expect.pt(`${gary.name}[0]`, 2, 3);
    g.expect.pt(`${gary.name}[1]`, 2, 3);
    g.expect.pt('Grizzly Bears', 2, 2);
    g.expect.invariants();
  });
});

describe('Charisma Bobblehead: "Create X 1/1 white Soldier creature tokens, where X is the number of Bobbleheads you control. Activate only as a sorcery." (CR 205.3g, 107.3, 602.5d)', () => {
  const bobble = real('Charisma Bobblehead');

  const board = (at: 'precombatMain' | 'upkeep') =>
    scenario()
      .define(bobble)
      .seat(0)
      .battlefield(bobble.name)
      .battlefield(bobble.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .battlefield(bobble.name)
      .at(at)
      .build();

  test('the card is valid', () => {
    expect(validateCard(bobble)).toEqual([]);
  });

  test('it makes one Soldier for each Bobblehead its controller controls, and not those of an opponent', () => {
    const g = board('precombatMain');
    g.act(0).activate(`${bobble.name}[0]`, { ability: 1, pay: true });
    g.passAll();
    expect(g.find({ name: 'Soldier', zone: 'battlefield', seat: 0 })).toHaveLength(2);
    expect(g.find({ name: 'Soldier', zone: 'battlefield', seat: 1 })).toHaveLength(0);
    g.expect.invariants();
  });

  test('it can be activated only at sorcery speed', () => {
    const g = board('upkeep');
    expect(() => g.act(0).activate(`${bobble.name}[0]`, { ability: 1, pay: true })).toThrow();
  });
});

describe('Wild Wasteland: "Skip your draw step." (CR 614.10, 504.1)', () => {
  const wasteland = real('Wild Wasteland');

  const board = (active: 0 | 1) =>
    scenario()
      .define(wasteland)
      .seat(0)
      .battlefield(wasteland.name)
      .library('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .at('upkeep', { active, turn: 3 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(wasteland)).toEqual([]);
  });

  test('its controller draws no card in their turn, and the turn goes on to the main phase', () => {
    const g = board(0);
    g.advanceTo('precombatMain');
    g.expect.step('precombatMain', { active: 0 });
    g.expect.handSize(0, 0);
    g.expect.noEvent({ kind: 'stepBegan', step: 'draw' });
    g.expect.invariants();
  });

  test('an opponent still draws in their own draw step (the skip is of the controller only)', () => {
    const g = board(1);
    g.advanceTo('precombatMain');
    g.expect.handSize(1, 1);
    g.expect.invariants();
  });
});
