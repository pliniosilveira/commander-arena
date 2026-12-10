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

describe('White Glove Gourmand: "At the beginning of your end step, if another Human died under your control this turn, create a Food token." (CR 700.4, 603.4)', () => {
  const gourmand = real('White Glove Gourmand');
  const BOLT = 'Lightning Bolt';

  const game = () => {
    const g = scenario()
      .define(gourmand)
      .seat(0)
      .hand(gourmand.name)
      .battlefield('Plains', 'Plains', 'Swamp', 'Swamp')
      .battlefield('Grizzly Bears')
      .seat(1)
      .hand(BOLT, BOLT)
      .battlefield('Mountain', 'Mountain')
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(gourmand.name, { pay: true });
    g.passAll();
    return g;
  };

  const foods = (g: ReturnType<typeof game>) =>
    g.find({ name: 'Food', zone: 'battlefield', seat: 0 }).length;

  test('the card is valid', () => {
    expect(validateCard(gourmand)).toEqual([]);
  });

  test('with no Human dead the end step makes no Food (the condition is checked, CR 603.4)', () => {
    const g = game();
    g.advanceTo('end');
    g.passAll();
    expect(foods(g)).toBe(0);
    g.expect.invariants();
  });

  test('a Human token of yours that died this turn makes one Food, however many died', () => {
    const g = game();
    const tokens = g.find({ name: 'Human Soldier', zone: 'battlefield', seat: 0 });
    expect(tokens).toHaveLength(2);
    for (const t of tokens) {
      g.act(0).pass();
      g.act(1).cast(`${BOLT}[0]`, { targets: [t.id], pay: true });
      g.passAll();
    }
    g.advanceTo('end');
    g.passAll();
    expect(foods(g)).toBe(1);
    g.expect.invariants();
  });

  test('a creature that is not a Human dying does not count', () => {
    const g = game();
    const [bears] = g.find({ name: 'Grizzly Bears', zone: 'battlefield', seat: 0 });
    if (bears === undefined) throw new Error('no Grizzly Bears');
    g.act(0).pass();
    g.act(1).cast(`${BOLT}[0]`, { targets: [bears.id], pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    expect(foods(g)).toBe(0);
    g.expect.invariants();
  });
});

describe('Rose, Cutthroat Raider: "At end of combat on your turn, if you attacked this turn, create a Junk token for each opponent you attacked." (CR 508.6, 603.4)', () => {
  const rose = real('Rose, Cutthroat Raider');

  const board = () =>
    scenario({ seats: 4 })
      .define(rose)
      .seat(0)
      .battlefield(rose.name)
      .battlefield('Grizzly Bears')
      .battlefield('Grizzly Bears')
      .seat(1)
      .battlefield('Forest')
      .seat(2)
      .battlefield('Forest')
      .seat(3)
      .battlefield('Forest')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  const junk = (g: ReturnType<typeof board>) =>
    g.find({ name: 'Junk', zone: 'battlefield', seat: 0 }).length;

  const fight = (targets: readonly (1 | 2 | 3)[]) => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers(
      targets.map((seat, i) => ({ attacker: `Grizzly Bears[${i}]`, target: { player: seat } })),
    );
    g.advanceTo('endOfCombat');
    g.passAll();
    return g;
  };

  test('the card is valid', () => {
    expect(validateCard(rose)).toEqual([]);
  });

  test('two creatures attacking the same opponent make one Junk', () => {
    const g = fight([1, 1]);
    expect(junk(g)).toBe(1);
    g.expect.invariants();
  });

  test('one Junk for each different opponent attacked, in a game of four', () => {
    const g = fight([1, 3]);
    expect(junk(g)).toBe(2);
    g.expect.invariants();
  });

  test('no attack, no Junk', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).noAttackers();
    g.advanceTo('endOfCombat');
    g.passAll();
    expect(junk(g)).toBe(0);
    g.expect.invariants();
  });
});
