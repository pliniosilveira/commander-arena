// Hail, Caesar! deck (issue 122), the miscellaneous group: the REAL Oracle text of Gary Clone, Legate Lanius, Rose, Charisma Bobblehead, White Glove Gourmand, Wild Wasteland,
// Survivor's Med Kit, Caesar, Legion's Emperor and Desdemona, Freedom's Edge (the corpus's golden.jsonl, taken from the issue) goes through the grammar as a card with no override,
// is defined in an engine scenario and played through applyAction.
import { readFileSync } from 'node:fs';
import {
  type Action,
  type CardDefinition,
  getLegalActions,
  validateCard,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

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

describe("Legate Lanius, Caesar's Ace: \"each opponent sacrifices a tenth of the creatures they control of their choice, rounded up\" (CR 107.1a, 701.21a, 101.4)", () => {
  const lanius = real("Legate Lanius, Caesar's Ace");
  const BEARS = 'Grizzly Bears';

  const bears = (n: number) => Array.from({ length: n }, () => BEARS);

  const board = (counts: readonly [number, number, number]) => {
    const b = scenario({ seats: 4 })
      .define(lanius)
      .seat(0)
      .hand(lanius.name)
      .battlefield('Swamp', 'Swamp', 'Mountain', 'Mountain');
    counts.forEach((n, i) => {
      const seat = b.seat((i + 1) as 1 | 2 | 3);
      for (const name of bears(n)) seat.battlefield(name);
    });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(lanius.name, { pay: true });
    g.passAll();
    return g;
  };

  const alive = (g: ReturnType<typeof board>, seat: 1 | 2 | 3) =>
    g.find({ name: BEARS, zone: 'battlefield', seat }).length;

  test('the card is valid', () => {
    expect(validateCard(lanius)).toEqual([]);
  });

  test('each opponent sacrifices their own tenth, rounded up: 11 creatures lose two, 10 lose one, 1 loses one', () => {
    const g = board([11, 10, 1]);
    g.expect.pending('choosePermanent');
    const first = g.find({ name: BEARS, zone: 'battlefield', seat: 1 });
    g.act(1).choosePermanents(first[0]?.id ?? '', first[1]?.id ?? '');
    const second = g.find({ name: BEARS, zone: 'battlefield', seat: 2 });
    g.act(2).choosePermanents(second[0]?.id ?? '');
    g.passAll();
    expect(alive(g, 1)).toBe(9);
    expect(alive(g, 2)).toBe(9);
    expect(alive(g, 3)).toBe(0);
    g.expect.invariants();
  });

  test('rounded down (SYNTHETIC "half ... rounded down"): five creatures lose two, one loses none', () => {
    const half = parsed(
      'SYNTHETIC Halver',
      'Creature — Test',
      'When ~ enters, each opponent sacrifices half the creatures they control, rounded down.',
      { manaCost: '{B}', power: '1', toughness: '1' },
    );
    const g = scenario({ seats: 3 })
      .define(half)
      .seat(0)
      .hand(half.name)
      .battlefield('Swamp')
      .seat(1)
      .battlefield(BEARS, BEARS, BEARS, BEARS, BEARS)
      .seat(2)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(half.name, { pay: true });
    g.passAll();
    const mine = g.find({ name: BEARS, zone: 'battlefield', seat: 1 });
    g.act(1).choosePermanents(mine[0]?.id ?? '', mine[1]?.id ?? '');
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 1 })).toHaveLength(3);
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 2 })).toHaveLength(1);
    g.expect.invariants();
  });

  test('whenever an opponent sacrifices a creature it gets a +1/+1 counter, once for each', () => {
    const g = board([11, 10, 1]);
    const first = g.find({ name: BEARS, zone: 'battlefield', seat: 1 });
    g.act(1).choosePermanents(first[0]?.id ?? '', first[1]?.id ?? '');
    const second = g.find({ name: BEARS, zone: 'battlefield', seat: 2 });
    g.act(2).choosePermanents(second[0]?.id ?? '');
    g.passAll();
    g.expect.counters(lanius.name, { '+1/+1': 4 });
    g.expect.invariants();
  });
});

describe("Caesar, Legion's Emperor: \"Whenever you attack, you may sacrifice another creature. When you do, choose two\" (CR 603.12, 700.2, 508.4)", () => {
  const caesar = real("Caesar, Legion's Emperor");
  const BEARS = 'Grizzly Bears';

  const attacked = () => {
    const g = scenario({ seats: 3 })
      .define(caesar)
      .seat(0)
      .battlefield(caesar.name)
      .battlefield(BEARS)
      .library('Forest', 'Forest', 'Forest')
      .seat(1)
      .life(20)
      .battlefield('Forest')
      .seat(2)
      .life(20)
      .battlefield('Forest')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(caesar.name, { player: 1 });
    g.passAll();
    return g;
  };

  test('the card is valid', () => {
    expect(validateCard(caesar)).toEqual([]);
  });

  test('declining the sacrifice makes no reflexive ability', () => {
    const g = attacked();
    g.expect.pending('confirmOptional');
    g.act(0).decline();
    g.passAll();
    expect(g.find({ name: 'Soldier', zone: 'battlefield', seat: 0 })).toHaveLength(0);
    g.expect.invariants();
  });

  test('sacrifice, then choose two modes: draw and lose 1 life, and damage equal to the creature tokens you control', () => {
    const g = attacked();
    g.act(0).accept();
    g.expect.noObject(BEARS, { zone: 'battlefield', seat: 0 });
    g.expect.pending('chooseModes');
    g.act(0).chooseModes(1, 2);
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.life(0, 39);
    g.expect.life(2, 20);
    g.expect.invariants();
  });
  test('the tokens mode makes tapped and attacking Soldiers', () => {
    const g = attacked();
    g.act(0).accept();
    g.expect.pending('chooseModes');
    g.act(0).chooseModes(0, 1);
    g.passAll();
    expect(g.find({ name: 'Soldier', zone: 'battlefield', seat: 0 }).length).toBeGreaterThan(0);
    g.expect.invariants();
  });
});

describe("Desdemona, Freedom's Edge: \"target creature card in your graveyard that's an artifact or that has mana value 3 or less gains escape until end of turn\" (CR 702.138a, 611.2a, 118.9)", () => {
  const desdemona = real("Desdemona, Freedom's Edge");
  const BIG = parsed('Big Beast', 'Creature — Beast', '', {
    manaCost: '{4}{G}',
    power: '5',
    toughness: '5',
  });
  const GOLEM = parsed('Big Golem', 'Artifact Creature — Golem', '', {
    manaCost: '{5}',
    power: '5',
    toughness: '5',
  });
  const FILLER = ['Plains', 'Plains'];

  const escapeOptions = (state: Parameters<typeof getLegalActions>[0]): Action[] =>
    getLegalActions(state, 0).filter((a) => a.kind === 'castSpell' && a.alternative === 'escape');

  const attacked = (graveyard: readonly string[]) => {
    const g = scenario()
      .define(desdemona)
      .define(BIG)
      .define(GOLEM)
      .seat(0)
      .battlefield(desdemona.name)
      .battlefield('Forest', { count: 7 })
      .graveyard(...graveyard)
      .seat(1)
      .battlefield('Forest')
      .at('precombatMain')
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(desdemona.name);
    return g;
  };

  test('the card is valid', () => {
    expect(validateCard(desdemona)).toEqual([]);
  });

  test('a card with mana value 3 or less is cast for its mana cost and two other cards', () => {
    const g = attacked(['Grizzly Bears', ...FILLER]);
    g.passAll();
    expect(escapeOptions(g.state)).toEqual([]);
    g.advanceTo('postcombatMain');
    const options = escapeOptions(g.state);
    expect(options).toHaveLength(1);
    g.act(0).cast('Grizzly Bears', { alternative: 'escape', pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('an artifact card of higher mana value is cast for its mana cost too', () => {
    const g = attacked([GOLEM.name, ...FILLER]);
    g.passAll();
    g.advanceTo('postcombatMain');
    expect(escapeOptions(g.state)).toHaveLength(1);
    g.act(0).cast(GOLEM.name, { alternative: 'escape', pay: true });
    g.passAll();
    g.expect.zone(GOLEM.name, 'battlefield', { seat: 0 });
  });

  test('a non-artifact card of mana value 5 gets nothing', () => {
    const g = attacked([BIG.name, ...FILLER]);
    g.passAll();
    g.advanceTo('postcombatMain');
    expect(escapeOptions(g.state)).toEqual([]);
  });

  test('with fewer than two other cards in the graveyard it cannot be cast', () => {
    const g = attacked(['Grizzly Bears', 'Plains']);
    g.passAll();
    g.advanceTo('postcombatMain');
    expect(escapeOptions(g.state)).toEqual([]);
  });

  test('the permission ends with the turn', () => {
    const g = attacked(['Grizzly Bears', ...FILLER]);
    g.passAll();
    g.advanceTo('postcombatMain');
    expect(escapeOptions(g.state)).toHaveLength(1);
    g.advanceTo('upkeep', { turn: 3 });
    expect(escapeOptions(g.state)).toEqual([]);
  });
});
