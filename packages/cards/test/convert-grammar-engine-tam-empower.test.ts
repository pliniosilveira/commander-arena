// Issue 1144 (Tam deck), the counted "Empower Jace X" and "Proliferate X times": Jace, Reality Sculptor's +1, Overwrite the Multiverse, Repurposed Enforcer, Violent Echoes and
// Tam, the Possibility's activated ability, read from their real Oracle text and run by the engine.
// Pins: CR 701.71a (Empower Jace: create the token if you control none, then put N loyalty counters on a Jace token you control), CR 107.3c (X defined by the text is read
// while the spell or ability is on the stack), CR 120.4a and 120.10 (excess damage: beyond lethal damage for a creature, beyond its loyalty for a planeswalker), CR 205.3j
// (planeswalker types), CR 701.34a (proliferate: each time a choice of its own).
// The rulings of Scryfall are in the comments of the tests they decide.
import { readFileSync } from 'node:fs';
import { getView } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { real } from './agatha-helpers';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const OVERWRITE = real('Overwrite the Multiverse');
const ENFORCER = real('Repurposed Enforcer'); // 3/2
const ECHOES = real('Violent Echoes');
const TAM = real('Tam, the Possibility'); // 2/4
const BEARS = 'Grizzly Bears'; // 2/2
const WALL = 'Wall of Stone'; // 0/8
const WALKER = 'SYNTHETIC Loyalty Walker'; // Dack, loyalty 4
const COMMANDER_WALKER = 'SYNTHETIC Walker Commander'; // Dack, loyalty 4
const KEEPER = 'SYNTHETIC Empower Keeper'; // "When this creature enters, empower Jace 2."

/** The Jace planeswalker tokens `seat` controls. */
const jaces = (g: ScenarioGame, seat = 0) =>
  getView(g.state, seat).battlefield.filter(
    (o) => o.name === 'Jace' && o.isToken && o.controller === seat,
  );

describe('Jace, Reality Sculptor: "+1: Empower Jace X, where X is the number of Islands you control."', () => {
  test('"Jace" after "empower" is the token\'s type, not the card: X counts the Islands you control', () => {
    const card = parseGolden(
      readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
    ).find((c) => c.name === 'Jace, Reality Sculptor');
    if (card === undefined) throw new Error('Jace, Reality Sculptor is not in the golden corpus');
    const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
    expect(imported.support.unparsed.map((u) => u.text)).not.toContainEqual(
      expect.stringContaining('Empower'),
    );
    expect(imported.definition.faces[0]?.abilities[0]).toEqual({
      kind: 'activated',
      cost: [{ kind: 'loyalty', change: 1 }],
      effect: {
        kind: 'empowerJace',
        amount: { kind: 'countOf', filter: { subtypes: ['Island'], controller: 'you' } },
      },
    });
  });
});

describe('Overwrite the Multiverse: "Exile all creatures. Empower Jace X, where X is the number of creatures exiled this way."', () => {
  const board = (seats = 2) => {
    let b = scenario({ seats })
      .define(OVERWRITE)
      .seat(0)
      .library('Swamp', { count: 6 })
      .hand(OVERWRITE.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', BEARS);
    for (let s = 1; s < seats; s += 1) {
      b = b.seat(s).library('Swamp', { count: 6 }).battlefield(BEARS, 'Serra Angel');
    }
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('every creature is exiled, and the Jace token gets one loyalty counter for each (yours and theirs)', () => {
    const g = board();
    g.act(0).cast(OVERWRITE.name, { pay: true });
    g.passAll();
    expect(getView(g.state, 0).battlefield.filter((o) => o.types.includes('creature'))).toEqual([]);
    expect(jaces(g)).toHaveLength(1);
    expect(jaces(g)[0]?.counters.loyalty).toBe(3);
  });

  test('with four players, the creatures of every opponent count: 1 + 2 + 2 + 2 = 7', () => {
    const g = board(4);
    g.act(0).cast(OVERWRITE.name, { pay: true });
    g.passAll();
    expect(jaces(g)[0]?.counters.loyalty).toBe(7);
  });

  test('no creature exiled: the token is still created, with no counter, and dies (CR 701.71a, 704.5i)', () => {
    const g = scenario()
      .define(OVERWRITE)
      .seat(0)
      .library('Swamp', { count: 6 })
      .hand(OVERWRITE.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .seat(1)
      .library('Swamp', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(OVERWRITE.name, { pay: true });
    g.passAll();
    g.expect.eventLog([{ kind: 'tokenCreated', name: 'Jace' }]);
    g.expect.noEvent({ kind: 'counterAdded', counter: 'loyalty' });
    expect(jaces(g)).toHaveLength(0);
  });
});

describe('Repurposed Enforcer: "Whenever this creature attacks, empower Jace X, where X is the number of creatures you control."', () => {
  test('attacking with two other creatures: X is 3, counted as the trigger resolves', () => {
    const g = scenario()
      .define(ENFORCER)
      .seat(0)
      .library('Plains', { count: 6 })
      .battlefield(ENFORCER.name, BEARS, BEARS)
      .seat(1)
      .library('Plains', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(ENFORCER.name);
    g.passAll();
    expect(jaces(g)).toHaveLength(1);
    expect(jaces(g)[0]?.counters.loyalty).toBe(3);
  });

  test('a Jace token you already control gets the counters: no second token (ruling 2026-08-21)', () => {
    const g = scenario()
      .define(ENFORCER)
      .seat(0)
      .library('Plains', { count: 6 })
      .hand(KEEPER)
      .battlefield(ENFORCER.name, 'Plains', 'Plains', 'Plains')
      .seat(1)
      .library('Plains', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(KEEPER, { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(ENFORCER.name);
    g.passAll();
    // The Enforcer and the Keeper: 2, on the token of 2.
    expect(jaces(g)).toHaveLength(1);
    expect(jaces(g)[0]?.counters.loyalty).toBe(4);
  });
});

describe('Violent Echoes: "~ deals 6 damage to target creature or planeswalker. If excess damage was dealt to that permanent this way, empower Jace X, where X is that excess damage."', () => {
  const board = (target: string) =>
    scenario()
      .define(ECHOES)
      .seat(0)
      .library('Mountain', { count: 6 })
      .hand(ECHOES.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library('Mountain', { count: 6 })
      .battlefield(target)
      .at('precombatMain', { active: 0 })
      .build();

  test('6 damage to a 2/2: the excess is 4 (ruling: damage greater than lethal damage)', () => {
    const g = board(BEARS);
    g.act(0).cast(ECHOES.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard');
    expect(jaces(g)[0]?.counters.loyalty).toBe(4);
  });

  test('damage already marked counts: a 4/4 with 1 damage takes 3 lethal, so the excess is 3 (CR 120.4a)', () => {
    const g = scenario()
      .define(ECHOES)
      .seat(0)
      .library('Mountain', { count: 6 })
      .hand(ECHOES.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library('Mountain', { count: 6 })
      .battlefield('Serra Angel', { damage: 1 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(ECHOES.name, { targets: ['Serra Angel'], pay: true });
    g.passAll();
    expect(jaces(g)[0]?.counters.loyalty).toBe(3);
  });

  test('6 damage to a planeswalker with 4 loyalty: the excess is 2 (ruling: damage in excess of its loyalty)', () => {
    const g = board(WALKER);
    g.act(0).cast(ECHOES.name, { targets: [WALKER], pay: true });
    g.passAll();
    g.expect.zone(WALKER, 'graveyard');
    expect(jaces(g)[0]?.counters.loyalty).toBe(2);
  });

  test('no excess damage (a 0/8): no Jace token is created', () => {
    const g = board(WALL);
    g.act(0).cast(ECHOES.name, { targets: [WALL], pay: true });
    g.passAll();
    g.expect.damage(WALL, 6);
    g.expect.noEvent({ kind: 'tokenCreated' });
    expect(jaces(g)).toHaveLength(0);
  });
});

describe('Tam, the Possibility: "{W}{U}{B}{R}{G}, {T}: Proliferate X times, where X is the number of planeswalker types among planeswalkers you control."', () => {
  const board = (own: readonly string[], hand: readonly string[] = []) =>
    scenario()
      .define(TAM)
      .seat(0)
      .library('Plains', { count: 10 })
      .hand(...hand)
      .battlefield(TAM.name, 'Plains', 'Island', 'Swamp', 'Mountain', 'Forest')
      .battlefield('Island', { label: 'spare1' })
      .battlefield('Island', { label: 'spare2' })
      .battlefield('Island', { label: 'spare3' })
      .battlefield(BEARS, { label: 'mine', counters: { '+1/+1': 1 } })
      .battlefield(...own)
      .seat(1)
      .library('Plains', { count: 10 })
      .battlefield('SYNTHETIC X Walker')
      .at('precombatMain', { active: 0 })
      .build();

  /** Answers each proliferate decision with the Bears, and returns how many there were. */
  const proliferations = (g: ScenarioGame): number => {
    let n = 0;
    while (
      g.state.pending?.kind === 'choosePermanent' &&
      g.state.pending.purpose === 'proliferate'
    ) {
      g.choose({ kind: 'choosePermanents', objects: [g.id('mine')], players: [] });
      n += 1;
    }
    return n;
  };

  test("two planeswalkers of one type are one type; an opponent's planeswalker is not counted: one proliferate", () => {
    const g = board([WALKER, COMMANDER_WALKER]);
    g.act(0).activate(TAM.name, { pay: true });
    g.passAll();
    expect(proliferations(g)).toBe(1);
    g.expect.counters('mine', { '+1/+1': 2 });
  });

  test('a Dack and a Jace token: two types, two proliferates, each its own choice (ruling: you need not choose the same set)', () => {
    const g = board([WALKER], [KEEPER]);
    g.act(0).tapForMana('spare1').tapForMana('spare2').tapForMana('spare3');
    g.act(0).cast(KEEPER, { pay: true });
    g.passAll();
    g.act(0).activate(TAM.name, { pay: true });
    g.passAll();
    expect(proliferations(g)).toBe(2);
    g.expect.counters('mine', { '+1/+1': 3 });
  });

  test('no planeswalker: X is 0 and nothing is asked', () => {
    const g = board([]);
    g.act(0).activate(TAM.name, { pay: true });
    g.passAll();
    expect(proliferations(g)).toBe(0);
    g.expect.counters('mine', { '+1/+1': 1 });
  });
});
