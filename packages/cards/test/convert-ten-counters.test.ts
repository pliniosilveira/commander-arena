// The +1/+1 counter and Knight cards of the ten-counters group. The REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no override and are
// played. Pins: CR 115.3 (distinct targets), CR 122.1, 122.6 (counters and what puts them), CR 614.1a (replacement), CR 608.2h (amounts read as the effect runs).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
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
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const ALHARU = real('Alharu, Solemn Ritualist');
const STRONGHOLD = real('Bretagard Stronghold');
const MENTOR = real('Conclave Mentor');
const EXTERMINATOR = real('Falkenrath Exterminator');
const HINDERVINES = real('Hindervines');
const SLURRK = real('Slurrk, All-Ingesting');
const ION = real('Ion Storm');
const KNIGHT = real('Acclaimed Contender');
const WAVE = real('Vodalian Wave-Knight');
const MANTLE = real("Conjurer's Mantle");
const ARYEL = real('Aryel, Knight of Windgrace');
const PALM = real('Bright-Palm, Soul Awakener');
const UNREST = real('Uncivil Unrest');
const ROSE = real('Knights of the Black Rose');
const WURM = real('Emergent Woodwurm');
const HAAKON = real('Haakon, Stromgald Scourge');
const COMMAND = real("Dromoka's Command");
const MASTER = real('Mirror-Style Master');

const BEARS = 'Grizzly Bears';
const LIB = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains'];
const PLAINS = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains'];

const table = () => {
  let s = scenario({ seats: 3 });
  for (const card of [
    ALHARU,
    STRONGHOLD,
    MENTOR,
    EXTERMINATOR,
    HINDERVINES,
    SLURRK,
    ION,
    KNIGHT,
    WAVE,
    MANTLE,
    ARYEL,
    PALM,
    UNREST,
    ROSE,
    WURM,
    HAAKON,
    COMMAND,
    MASTER,
  ])
    s = s.define(card);
  return s;
};

describe('Alharu, Solemn Ritualist', () => {
  test('puts one counter on each of up to two other creatures', () => {
    const g = table()
      .seat(0)
      .hand(ALHARU.name)
      .library(...LIB)
      .battlefield(...PLAINS)
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b' })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .build();
    g.act(0).cast(ALHARU.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets('a', 'b');
    g.passAll();
    expect(g.object('a').counters['+1/+1']).toBe(1);
    expect(g.object('b').counters['+1/+1']).toBe(1);
    g.expect.invariants();
  });

  test('a nontoken creature with a counter that dies leaves one Spirit', () => {
    const g = table()
      .seat(0)
      .hand('Lightning Bolt', 'Lightning Bolt')
      .library(...LIB)
      .battlefield('Mountain', 'Mountain')
      .battlefield(ALHARU.name)
      .battlefield(BEARS, { label: 'a', counters: { '+1/+1': 1 } })
      .battlefield(BEARS, { label: 'plain' })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .build();
    g.act(0).cast(
      { name: 'Lightning Bolt', zone: 'hand', nth: 0 },
      { targets: ['plain'], pay: true },
    );
    g.passAll();
    expect(g.find({ name: 'Spirit' })).toHaveLength(0);
    g.act(0).cast({ name: 'Lightning Bolt', zone: 'hand', nth: 0 }, { targets: ['a'], pay: true });
    g.passAll();
    g.passAll();
    expect(g.find({ name: 'Spirit' })).toHaveLength(1);
    g.expect.invariants();
  });
});

describe('Bretagard Stronghold', () => {
  test('both targets get a counter, vigilance and lifelink', () => {
    const g = table()
      .seat(0)
      .library(...LIB)
      .battlefield(STRONGHOLD.name, 'Forest', 'Plains', 'Plains')
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b' })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .build();
    g.act(0).activate(STRONGHOLD.name, { targets: ['a', 'b'], pay: true });
    g.passAll();
    for (const label of ['a', 'b']) {
      expect(g.object(label).counters['+1/+1']).toBe(1);
      g.expect.derived(label, { keywords: ['vigilance', 'lifelink'] });
    }
    g.expect.invariants();
  });
});

describe('Conclave Mentor', () => {
  test('one more counter on my creatures only, and life equal to its power as it dies', () => {
    const g = table()
      .seat(0)
      .hand('Lightning Bolt')
      .library(...LIB)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .battlefield(EXTERMINATOR.name, { label: 'exterminator' })
      .battlefield(MENTOR.name, { label: 'mentor', counters: { '+1/+1': 1 } })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .build();
    g.act(0).cast('Lightning Bolt', { targets: ['mentor'], pay: true });
    g.passAll();
    g.passAll();
    g.expect.life(0, 43);
    g.expect.invariants();
  });
});

describe('Falkenrath Exterminator', () => {
  test('the damage is the number of +1/+1 counters on it', () => {
    const g = table()
      .seat(0)
      .library(...LIB)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .battlefield(EXTERMINATOR.name, { label: 'exterminator', counters: { '+1/+1': 2 } })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .battlefield(BEARS, { label: 'theirs' })
      .build();
    g.act(0).activate('exterminator', { targets: ['theirs'], pay: true });
    g.passAll();
    expect(g.find({ name: BEARS })).toHaveLength(1);
    expect(g.find({ name: BEARS })[0]?.zone).toBe('graveyard');
  });
});

describe('Hindervines', () => {
  test('only creatures without +1/+1 counters are stopped', () => {
    const g = table()
      .seat(0)
      .library(...LIB)
      .battlefield(BEARS, { label: 'plain' })
      .battlefield(BEARS, { label: 'big', counters: { '+1/+1': 1 } })
      .seat(1)
      .library(...LIB)
      .hand(HINDERVINES.name)
      .battlefield('Forest', 'Forest', 'Forest')
      .seat(2)
      .library(...LIB)
      .build();
    g.pass(0);
    g.act(1).cast(HINDERVINES.name, { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'plain', target: { player: 1 } },
      { attacker: 'big', target: { player: 2 } },
    ]);
    g.advanceTo('postcombatMain');
    g.expect.life(1, 40);
    g.expect.life(2, 37);
  });
});

describe('Slurrk, All-Ingesting', () => {
  const board = (counters: number) =>
    table()
      .seat(0)
      .hand('Lightning Bolt')
      .library(...LIB)
      .battlefield('Mountain')
      .battlefield(SLURRK.name, { counters: { '+1/+1': 2 } })
      .battlefield(BEARS, { label: 'a', counters: { '+1/+1': 1 } })
      .battlefield(BEARS, { label: 'b', counters: { '+1/+1': counters } })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .build();

  test('its own death puts a counter on each creature with one', () => {
    const g = board(0);
    g.act(0).cast('Lightning Bolt', { targets: [SLURRK.name], pay: true });
    g.passAll();
    g.passAll();
    expect(g.object('a').counters['+1/+1']).toBe(2);
    expect(g.object('b').counters['+1/+1'] ?? 0).toBe(0);
    g.expect.invariants();
  });

  test('another creature with a counter dying does it, one without does not', () => {
    const g = board(0);
    g.act(0).cast('Lightning Bolt', { targets: ['b'], pay: true });
    g.passAll();
    g.passAll();
    expect(g.object('a').counters['+1/+1']).toBe(1);
  });
});

describe('Ion Storm', () => {
  const board = () =>
    table()
      .seat(0)
      .library(...LIB)
      .battlefield('Mountain', 'Mountain', ION.name)
      .battlefield(BEARS, { label: 'charged', counters: { charge: 1 } })
      .battlefield(BEARS, { label: 'grown', counters: { '+1/+1': 1 } })
      .battlefield(BEARS, { label: 'shrunk', counters: { oil: 1 } })
      .seat(1)
      .library(...LIB)
      .battlefield(BEARS, { label: 'theirs', counters: { '+1/+1': 1 } })
      .seat(2)
      .library(...LIB)
      .build();

  test('only my +1/+1 and charge counters can be removed', () => {
    const g = board();
    g.act(0).activate(ION.name, { targets: [{ player: 2 }], pay: true });
    const pending = g.state.pending;
    if (pending?.kind !== 'chooseOption') throw new Error(`pending is ${pending?.kind}`);
    expect(pending.options).toEqual([
      'charge counter on Grizzly Bears (yours)',
      '+1/+1 counter on Grizzly Bears (yours)',
    ]);
    g.act(0).chooseOption('charge counter on Grizzly Bears (yours)');
    g.passAll();
    expect(g.object('charged').counters.charge ?? 0).toBe(0);
    g.expect.life(2, 38);
  });
});

describe('Vodalian Wave-Knight', () => {
  test('each other Merfolk or Knight gets one counter, once', () => {
    const g = table()
      .seat(0)
      .library(...LIB)
      .battlefield(WAVE.name)
      .battlefield(KNIGHT.name, { label: 'knight' })
      .battlefield(BEARS, { label: 'bears' })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .at('upkeep', { active: 0, turn: 3 })
      .build();
    g.advanceTo('precombatMain');
    g.passAll();
    expect(g.object('knight').counters['+1/+1']).toBe(1);
    expect(g.object(WAVE.name).counters['+1/+1'] ?? 0).toBe(0);
    expect(g.object('bears').counters['+1/+1'] ?? 0).toBe(0);
  });
});

describe('Acclaimed Contender', () => {
  const start = () =>
    table()
      .seat(0)
      .hand(KNIGHT.name)
      .library('Plains', 'Grizzly Bears', 'Sol Ring', WAVE.name, 'Plains', 'Plains')
      .battlefield(...PLAINS)
      .battlefield(WAVE.name)
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .build();

  test('with another Knight, one Knight, Aura, Equipment or legendary artifact may be taken', () => {
    const g = start();
    g.act(0).cast(KNIGHT.name, { pay: true });
    g.passAll();
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`pending is ${d?.kind}`);
    // Of the top five (the fifth is below), only the Vodalian Wave-Knight is a Knight; Sol Ring and Grizzly Bears are not.
    expect(d.legal).toHaveLength(1);
    g.act(0).chooseCards(WAVE.name);
    g.expect.handSize(0, 1);
  });
});

describe("Conjurer's Mantle", () => {
  test('a card sharing a creature type with the attacker may be taken', () => {
    const g = table()
      .seat(0)
      .library('Grizzly Bears', 'Llanowar Elves', 'Plains', 'Plains', 'Plains', 'Plains')
      .battlefield(MANTLE.name, { attachedTo: 'bear' })
      .battlefield(BEARS, { label: 'bear' })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('bear', { player: 1 });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`pending is ${d?.kind}`);
    expect(d.legal).toHaveLength(1);
    g.act(0).chooseCards('Grizzly Bears');
    expect(
      g
        .find({ name: BEARS })
        .map((o) => o.zone)
        .sort(),
    ).toEqual(['battlefield', 'hand']);
  });
});

describe('Aryel, Knight of Windgrace', () => {
  const start = () =>
    table()
      .seat(0)
      .library(...LIB)
      .battlefield('Swamp')
      .battlefield(ARYEL.name)
      .battlefield(KNIGHT.name, { label: 'k1' })
      .battlefield(KNIGHT.name, { label: 'k2' })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .battlefield(BEARS, { label: 'bears' })
      .battlefield('Serra Angel', { label: 'angel' })
      .build();

  test('only the values of X that leave a target are offered', () => {
    const g = start();
    g.act(0).activate(ARYEL.name, { ability: 2, pay: true });
    const d = g.state.pending;
    if (d?.kind !== 'chooseX') throw new Error(`pending is ${d?.kind}`);
    expect(d.values).toEqual([2]);
  });

  test('X is the Knights tapped: only creatures with power X or less can be targeted', () => {
    const g = start();
    g.act(0).activate(ARYEL.name, { ability: 2, pay: true });
    g.act(0).chooseX(2);
    expect(() => g.act(0).chooseTargets('angel')).toThrow();
    g.act(0).chooseTargets('bears');
    g.act(0).payAuto();
    g.passAll();
    expect(g.find({ name: BEARS })[0]?.zone).toBe('graveyard');
    expect(g.find({ name: KNIGHT.name }).every((o) => o.tapped)).toBe(true);
    g.expect.invariants();
  });
});

describe('Bright-Palm, Soul Awakener', () => {
  test('doubles counters and keeps small creatures from blocking that creature', () => {
    const g = table()
      .seat(0)
      .library(...LIB)
      .battlefield(PALM.name)
      .battlefield(BEARS, { label: 'bears', counters: { '+1/+1': 2 } })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .battlefield('Llanowar Elves', { label: 'elf' })
      .battlefield('Serra Angel', { label: 'angel' })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: PALM.name, target: { player: 2 } },
      { attacker: 'bears', target: { player: 2 } },
    ]);
    g.act(0).chooseTargets('bears');
    g.passAll();
    expect(g.object('bears').counters['+1/+1']).toBe(4);
    g.advanceTo('declareBlockers');
    expect(() => g.act(2).declareBlockers([{ blocker: 'elf', attacker: 'bears' }])).toThrow();
    g.act(2).declareBlockers([{ blocker: 'angel', attacker: 'bears' }]);
    g.expect.invariants();
  });
});

describe('Uncivil Unrest', () => {
  test('only creatures with a +1/+1 counter deal double damage', () => {
    const g = table()
      .seat(0)
      .library(...LIB)
      .battlefield(UNREST.name)
      .battlefield(BEARS, { label: 'counted', counters: { '+1/+1': 1 } })
      .battlefield(BEARS, { label: 'plain' })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'counted', target: { player: 1 } },
      { attacker: 'plain', target: { player: 2 } },
    ]);
    g.advanceTo('postcombatMain');
    g.expect.life(1, 34);
    g.expect.life(2, 38);
  });
});

describe('Knights of the Black Rose', () => {
  test('drains an opponent who takes the monarch only if you held it as the turn began', () => {
    const g = table()
      .seat(0)
      .hand(ROSE.name)
      .library(...LIB, ...LIB)
      .battlefield(...PLAINS, 'Swamp', 'Swamp', 'Swamp')
      .seat(1)
      .library(...LIB, ...LIB)
      .battlefield(BEARS, { label: 'b1' })
      .seat(2)
      .library(...LIB, ...LIB)
      .battlefield(BEARS, { label: 'b2' })
      .build();
    g.act(0).cast(ROSE.name, { pay: true });
    g.passAll();
    g.passAll();
    expect(g.state.monarch).toBe(0);
    g.advanceTo('declareAttackers', { attack: false, turn: 'next' });
    g.act(1).declareAttackers([{ attacker: 'b1', target: { player: 0 } }]);
    g.advanceTo('postcombatMain');
    expect(g.state.monarch).toBe(1);
    g.expect.life(1, 38);
    g.expect.life(0, 40 - 2 + 2);
    g.advanceTo('declareAttackers', { attack: false, turn: 'next' });
    g.act(2).declareAttackers([{ attacker: 'b2', target: { player: 1 } }]);
    g.advanceTo('postcombatMain');
    expect(g.state.monarch).toBe(2);
    g.expect.life(2, 40);
  });
});

describe('Emergent Woodwurm', () => {
  test('looks at cards equal to its power and may put a permanent with that mana value onto the battlefield', () => {
    const g = table()
      .seat(0)
      .library('Grizzly Bears', WURM.name, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .battlefield(WURM.name, { label: 'wurm', counters: { '+1/+1': 1 } })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('wurm', { player: 1 });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`pending is ${d?.kind}`);
    expect(g.object('wurm').counters['+1/+1']).toBe(1);
    // Power 5: the top five cards, less the Woodwurm itself (mana value 7).
    expect(d.legal).toHaveLength(4);
    g.act(0).chooseCards('Grizzly Bears');
    expect(g.find({ name: BEARS }).map((o) => o.zone)).toContain('battlefield');
    g.expect.invariants();
  });
});

describe('Haakon, Stromgald Scourge', () => {
  const start = (zone: 'hand' | 'graveyard') => {
    const g = table()
      .seat(0)
      .library(...LIB);
    if (zone === 'hand') g.hand(HAAKON.name);
    else g.graveyard(HAAKON.name, KNIGHT.name);
    return g
      .battlefield('Swamp', 'Swamp', 'Swamp', ...PLAINS)
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .build();
  };

  test('cannot be cast from the hand', () => {
    const g = start('hand');
    expect(() => g.act(0).cast(HAAKON.name, { pay: true })).toThrow();
  });

  test('is cast from the graveyard and then lets its controller cast Knights from there', () => {
    const g = start('graveyard');
    expect(() => g.act(0).cast(KNIGHT.name, { pay: true })).toThrow();
    g.act(0).cast(HAAKON.name, { pay: true });
    g.passAll();
    expect(g.find({ name: HAAKON.name })[0]?.zone).toBe('battlefield');
    g.act(0).cast(KNIGHT.name, { pay: true });
    g.passAll();
    expect(g.find({ name: KNIGHT.name })[0]?.zone).toBe('battlefield');
    g.expect.invariants();
  });
});

describe("Dromoka's Command", () => {
  test('prevents the damage of an instant and puts a counter', () => {
    const g = table()
      .seat(0)
      .hand(COMMAND.name)
      .library(...LIB)
      .battlefield('Forest', 'Plains')
      .battlefield(BEARS, { label: 'bears' })
      .seat(1)
      .hand('Lightning Bolt')
      .library(...LIB)
      .battlefield('Mountain')
      .seat(2)
      .library(...LIB)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast('Lightning Bolt', { targets: ['bears'], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(COMMAND.name, { modes: [0, 2], targets: ['Lightning Bolt', 'bears'], pay: true });
    g.passAll();
    g.passAll();
    expect(g.object('bears').zone).toBe('battlefield');
    expect(g.object('bears').counters['+1/+1']).toBe(1);
    expect(g.object('bears').damage).toBe(0);
    g.expect.invariants();
  });
});

describe('Mirror-Style Master', () => {
  test('copies the modified attackers, tapped and attacking, until end of combat', () => {
    const g = table()
      .seat(0)
      .library(...LIB)
      .battlefield(MASTER.name, { label: 'master' })
      .battlefield(BEARS, { label: 'counted', counters: { '+1/+1': 1 } })
      .battlefield(BEARS, { label: 'plain' })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'master', target: { player: 1 } },
      { attacker: 'counted', target: { player: 1 } },
      { attacker: 'plain', target: { player: 1 } },
    ]);
    g.passAll();
    const d = g.state.pending;
    if (d?.kind === 'chooseOption') g.act(0).chooseOption('player:1');
    g.passAll();
    const tokens = () => g.find({ name: BEARS }).filter((o) => o.zone === 'battlefield');
    expect(tokens()).toHaveLength(3);
    g.advanceTo('postcombatMain');
    expect(tokens()).toHaveLength(2);
    g.expect.invariants();
  });
});
