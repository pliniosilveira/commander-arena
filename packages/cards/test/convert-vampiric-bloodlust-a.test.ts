// Vampiric Bloodlust deck, group A (issue 217): the REAL Oracle text of Edgar Markov, Blood Baron of Vizkopa and Licia, Sanguine Tribune (the corpus's golden.jsonl) goes through the
// grammar with no override, is defined in an engine scenario and is played through applyAction, with three seats. The other cards are SYNTHETIC.
// Pins: CR 113.6b and 603.4 (Eminence: the ability works from the command zone and checks its "if" again as it resolves), 601.2i (cast triggers), 601.2f and 118.7a (cost
// reductions, generic mana only), 903.8 (commander tax), 602.5b ("Activate only ..."), 119.3 and 119.4 (life gained and paid), 611.3a (conditional static abilities).
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function golden(name: string) {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return card;
}

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const imported = importCard(fromGoldenCard(golden(name)), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

/** A SYNTHETIC card with its own name, type line, cost and text, read by the grammar. */
function synthetic(name: string, typeLine: string, manaCost: string, text: string): CardDefinition {
  const base = golden('Blood Baron of Vizkopa');
  const face = base.faces[0];
  if (face === undefined) throw new Error('no face');
  const row = {
    ...base,
    name,
    oracleId: `synthetic-${name}`,
    colorIdentity: [],
    faces: [
      {
        ...face,
        name,
        manaCost,
        typeLine,
        oracleText: text,
        colors: [],
        power: typeLine.includes('Creature') ? '2' : null,
        toughness: typeLine.includes('Creature') ? '2' : null,
      },
    ],
  };
  const imported = importCard(fromGoldenCard(row), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const vampire = synthetic('SYNTHETIC Vampire', 'Creature — Vampire', '{0}', '');
const bear = synthetic('SYNTHETIC Bear', 'Creature — Bear', '{0}', '');
const kill = synthetic('SYNTHETIC Kill', 'Instant', '{0}', 'Destroy target creature.');
const feast = synthetic('SYNTHETIC Feast', 'Instant', '{0}', 'You gain 3 life.');

const drain = synthetic('SYNTHETIC Drain', 'Instant', '{0}', 'You lose 10 life.');

const LIBRARY = Array.from({ length: 8 }, () => 'Swamp');

const onTable = (g: ScenarioGame) => getView(g.state, 0).battlefield;
const vampireTokens = (g: ScenarioGame): number => onTable(g).filter((o) => o.isToken).length;

describe('Edgar Markov', () => {
  const edgar = real('Edgar Markov');

  function board() {
    return scenario({ seats: 3 })
      .define(edgar)
      .define(vampire)
      .define(bear)
      .seat(0)
      .library(...LIBRARY)
      .commander(edgar.name)
      .hand(vampire.name, bear.name)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
  }

  test('the trigger leaves out the object of the ability ("another") and works in the command zone', () => {
    expect(edgar.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      alsoFunctionsInCommandZone: true,
      trigger: { kind: 'castSpell', by: 'you', filter: { other: true, subtypes: ['Vampire'] } },
    });
  });

  test('in the command zone: another Vampire spell makes a token, a Bear does not', () => {
    const g = board();
    g.act(0).cast(bear.name, { pay: true });
    g.passAll();
    expect(vampireTokens(g)).toBe(0);
    g.act(0).cast(vampire.name, { pay: true });
    g.passAll();
    expect(vampireTokens(g)).toBe(1);
  });

  test("an opponent's Vampire spell does not trigger it", () => {
    const g = scenario({ seats: 3 })
      .define(edgar)
      .define(vampire)
      .seat(0)
      .library(...LIBRARY)
      .commander(edgar.name)
      .seat(1)
      .library(...LIBRARY)
      .hand(vampire.name)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(vampire.name, { pay: true });
    g.passAll();
    expect(vampireTokens(g)).toBe(0);
  });

  test('on the battlefield it triggers too, and Edgar itself is not "another" Vampire spell', () => {
    const g = scenario({ seats: 3 })
      .define(edgar)
      .define(vampire)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(edgar.name)
      .hand(vampire.name)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(vampire.name, { pay: true });
    g.passAll();
    expect(vampireTokens(g)).toBe(1);
  });

  test('cast from the command zone, Edgar does not count its own spell', () => {
    const g = scenario({ seats: 3 })
      .define(edgar)
      .seat(0)
      .library(...LIBRARY)
      .commander(edgar.name)
      .battlefield('Mountain', { count: 2 })
      .battlefield('Plains', { count: 2 })
      .battlefield('Swamp', { count: 2 })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(edgar.name, { pay: true });
    g.passAll();
    expect(vampireTokens(g)).toBe(0);
    g.expect.zone(edgar.name, 'battlefield', { seat: 0 });
  });

  test.each(['graveyard', 'command zone'] as const)(
    'the trigger does nothing if Edgar has left the battlefield as it resolves (to the %s)',
    (destination) => {
      const g = scenario({ seats: 3 })
        .define(edgar)
        .define(vampire)
        .define(kill)
        .seat(0)
        .library(...LIBRARY)
        .battlefield(edgar.name, { commander: true })
        .hand(vampire.name, kill.name)
        .seat(1)
        .library(...LIBRARY)
        .seat(2)
        .library(...LIBRARY)
        .at('precombatMain', { active: 0 })
        .build();
      g.act(0).cast(vampire.name, { pay: true });
      expect(g.state.stack.length).toBe(2);
      g.act(0).cast(kill.name, { targets: [edgar.name], pay: true });
      g.act(0).pass();
      g.act(1).pass();
      g.act(2).pass();
      if (destination === 'command zone') g.act(0).sendToCommandZone();
      else g.act(0).declineCommandZone();
      g.passAll();
      expect(vampireTokens(g)).toBe(0);
    },
  );

  test('attacking puts a +1/+1 counter on each Vampire you control and nothing else', () => {
    const g = scenario({ seats: 3 })
      .define(edgar)
      .define(vampire)
      .define(bear)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(edgar.name, vampire.name, bear.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(vampire.name)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: edgar.name, target: { player: 2 } }]);
    g.passAll();
    const counters = onTable(g)
      .map((o) => `${o.name}@${o.owner}:${o.counters['+1/+1'] ?? 0}`)
      .sort();
    expect(counters).toEqual(
      [
        `${bear.name}@0:0`,
        `${edgar.name}@0:1`,
        `${vampire.name}@0:1`,
        `${vampire.name}@1:0`,
      ].sort(),
    );
  });
});

describe('Blood Baron of Vizkopa', () => {
  const baron = real('Blood Baron of Vizkopa');

  /** Seat 0 has the Baron at `mine` life; the two opponents have `first` and `second` life. */
  function stats(mine: number, first: number, second: number) {
    const g = scenario({ seats: 3 })
      .define(baron)
      .seat(0)
      .life(mine)
      .library(...LIBRARY)
      .battlefield(baron.name)
      .seat(1)
      .life(first)
      .library(...LIBRARY)
      .seat(2)
      .life(second)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    const found = getView(g.state, 0).battlefield.find((o) => o.name === baron.name);
    return {
      power: found?.power,
      toughness: found?.toughness,
      flying: JSON.stringify(found?.keywords ?? []).includes('flying'),
    };
  }

  test('one of the opponents at 10 or less is enough, with 30 or more life', () => {
    expect(stats(30, 40, 10)).toEqual({ power: 10, toughness: 10, flying: true });
    expect(stats(40, 10, 40)).toEqual({ power: 10, toughness: 10, flying: true });
  });

  test('both halves must hold', () => {
    const plain = { power: 4, toughness: 4, flying: false };
    expect(stats(29, 40, 10)).toEqual(plain);
    expect(stats(30, 11, 11)).toEqual(plain);
    expect(stats(10, 40, 40)).toEqual(plain);
  });
});

describe('Licia, Sanguine Tribune', () => {
  const licia = real('Licia, Sanguine Tribune');

  function board(lands: number) {
    return scenario({ seats: 3 })
      .define(licia)
      .define(feast)
      .seat(0)
      .library(...LIBRARY)
      .commander(licia.name)
      .hand(feast.name)
      .battlefield('Mountain', 'Plains', 'Swamp', ...Array.from({ length: lands }, () => 'Swamp'))
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
  }

  test('costs {1} less for each life gained this turn, down to {R}{W}{B}', () => {
    const g = board(2);
    g.expect.illegal(0, { cast: licia.name });
    g.act(0).cast(feast.name, { pay: true });
    g.passAll();
    g.expect.legal(0, { cast: licia.name });
    g.act(0).cast(licia.name, { pay: true });
    g.passAll();
    g.expect.zone(licia.name, 'battlefield', { seat: 0 });
  });

  test('the colored mana is never reduced', () => {
    for (const [third, castable] of [
      ['Mountain', false],
      ['Swamp', true],
    ] as const) {
      const g = scenario({ seats: 3 })
        .define(licia)
        .define(feast)
        .seat(0)
        .library(...LIBRARY)
        .commander(licia.name)
        .hand(feast.name, feast.name, feast.name)
        .battlefield('Mountain', 'Plains', third)
        .seat(1)
        .library(...LIBRARY)
        .seat(2)
        .library(...LIBRARY)
        .at('precombatMain', { active: 0 })
        .build();
      for (let i = 0; i < 3; i += 1) {
        g.act(0).cast(`${feast.name}[0]`, { pay: true });
        g.passAll();
      }
      if (castable) g.expect.legal(0, { cast: licia.name });
      else g.expect.illegal(0, { cast: licia.name });
    }
  });

  test('the commander tax is added before the reduction, and life lost afterwards does not count', () => {
    for (const [lands, castable] of [
      [6, false],
      [7, true],
    ] as const) {
      const g = scenario({ seats: 3 })
        .define(licia)
        .define(feast)
        .define(drain)
        .seat(0)
        .library(...LIBRARY)
        .commander(licia.name, { casts: 1 })
        .hand(feast.name, drain.name)
        .battlefield('Mountain', 'Plains', ...Array.from({ length: lands - 2 }, () => 'Swamp'))
        .seat(1)
        .library(...LIBRARY)
        .seat(2)
        .library(...LIBRARY)
        .at('precombatMain', { active: 0 })
        .build();
      g.act(0).cast(feast.name, { pay: true });
      g.passAll();
      g.act(0).cast(drain.name, { pay: true });
      g.passAll();
      // {5}{R}{W}{B}, {2} tax, {3} less: seven mana, though the life total fell.
      if (castable) g.expect.legal(0, { cast: licia.name });
      else g.expect.illegal(0, { cast: licia.name });
    }
  });

  /** Licia on the battlefield, seat 0 at `life`, in the turn of `active`. */
  function onTable(life: number, active: 0 | 1) {
    return scenario({ seats: 3 })
      .define(licia)
      .seat(0)
      .life(life)
      .library(...LIBRARY)
      .battlefield(licia.name)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active })
      .build();
  }

  test('pays 5 life for three +1/+1 counters, once in the turn', () => {
    const g = onTable(40, 0);
    g.act(0).activate(licia.name);
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(35);
    expect(g.object({ name: licia.name }).counters['+1/+1']).toBe(3);
    g.expect.illegal(0, { activate: licia.name });
  });

  test("not in an opponent's turn", () => {
    const g = onTable(40, 1);
    g.act(1).pass();
    g.act(2).pass();
    g.expect.illegal(0, { activate: licia.name });
  });

  test('not with less than 5 life', () => {
    onTable(4, 0).expect.illegal(0, { activate: licia.name });
    onTable(5, 0).expect.legal(0, { activate: licia.name });
  });
});
