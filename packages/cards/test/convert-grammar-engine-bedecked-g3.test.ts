// Bedecked Brokers deck (issue 171), group 3: Park Heights Maverick, Roalesk, Apex Hybrid, Kros, Defense Contractor, Family's Favor, Aven Mimeomancer and Declaration in Stone, played
// through applyAction from the REAL Oracle text of the golden corpus (no override). Pins: CR 701.34a (proliferate, done twice in a row with a choice each), CR 603.2c (one ability
// for each event of "or"), CR 122.6 (a trigger on counters put), CR 701.15a (goad), CR 611.2a and 500.1 (until your next turn), CR 611.2b and 613.4b (a base power and toughness and a
// keyword for as long as the creature has a counter), CR 201.2 and 608.2c (the creatures with the same name), CR 701.16a (investigate). Rule text checked with `pnpm rule`.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const LIBRARY = Array.from({ length: 12 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const VANILLA = 'SYNTHETIC Vanilla 2/2';

describe('Roalesk, Apex Hybrid: when it dies, proliferate, then proliferate again', () => {
  const roalesk = real('Roalesk, Apex Hybrid');

  test('the card is valid and its death trigger proliferates twice', () => {
    expect(validateCard(roalesk)).toEqual([]);
    const abilities = roalesk.faces[0]?.abilities ?? [];
    expect(abilities).toContainEqual({
      kind: 'triggered',
      trigger: { kind: 'dies', what: { kind: 'this' } },
      effect: { kind: 'proliferate', times: 2 },
    });
  });

  test('two proliferates, each its own choice: a counter is added twice', () => {
    const g = scenario()
      .define(roalesk)
      .seat(0)
      .library(...LIBRARY)
      .hand('Murder')
      .pool('BBB')
      .battlefield(roalesk.name)
      .battlefield(BEARS, { label: 'bears', counters: { '+1/+1': 1 } })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('Murder', { pay: true, targets: [roalesk.name] });
    g.passAll();
    g.expect.zone(roalesk.name, 'graveyard', { seat: 0 });
    g.act(0).choosePermanents('bears');
    g.expect.counters('bears', { '+1/+1': 2 });
    g.act(0).choosePermanents('bears');
    g.expect.counters('bears', { '+1/+1': 3 });
    g.expect.invariants();
  });
});

describe('Park Heights Maverick: whenever it deals combat damage to a player or dies, proliferate', () => {
  const maverick = real('Park Heights Maverick');
  const start = () =>
    scenario()
      .define(maverick)
      .seat(0)
      .library(...LIBRARY)
      .hand('Murder')
      .pool('BBB')
      .battlefield(maverick.name, { label: 'maverick' })
      .battlefield(BEARS, { label: 'bears', counters: { '+1/+1': 1 } })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the card is valid and the two events are two abilities of one text (CR 603.2c)', () => {
    expect(validateCard(maverick)).toEqual([]);
    const triggers = (maverick.faces[0]?.abilities ?? [])
      .filter((a) => a.kind === 'triggered')
      .map((a) => (a.kind === 'triggered' ? a.trigger.kind : null));
    expect(triggers).toContain('dealsCombatDamage');
    expect(triggers).toContain('dies');
  });

  test('it dies: proliferate once', () => {
    const g = start();
    g.act(0).cast('Murder', { pay: true, targets: ['maverick'] });
    g.passAll();
    g.expect.zone(maverick.name, 'graveyard', { seat: 0 });
    g.act(0).choosePermanents('bears');
    g.expect.counters('bears', { '+1/+1': 2 });
    g.expect.invariants();
  });

  test('it deals combat damage to a player: proliferate once', () => {
    const g = start();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['maverick']);
    // Dethrone (the player with the most life, tied) puts a counter on it; the damage then proliferates.
    g.advanceTo('combatDamage');
    for (let guard = 0; guard < 8 && g.state.pending?.kind === 'priority'; guard += 1) g.passAll();
    g.act(0).choosePermanents('bears');
    g.expect.counters('bears', { '+1/+1': 2 });
    g.expect.invariants();
  });
});

describe("Kros, Defense Contractor: whenever you put counters on a creature you don't control, tap it, goad it, it gains trample until your next turn", () => {
  const kros = real('Kros, Defense Contractor');
  const BOON = 'SYNTHETIC Counter Boon'; // {G} instant: two +1/+1 counters on target creature
  const start = (step: 'precombatMain' | 'end') =>
    scenario()
      .define(kros)
      .seat(0)
      .library(...LIBRARY)
      .hand(BOON)
      .pool('G')
      .battlefield(kros.name)
      .battlefield(BEARS, { label: 'mine' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(VANILLA, { label: 'theirs' })
      .at(step, step === 'end' ? { active: 1, turn: 2 } : { active: 0, turn: 3 })
      .build();
  const goaded = (g: ReturnType<typeof start>) =>
    g.state.continuousEffects.some((e) => e.change.kind === 'goaded' && e.change.by === 0);

  test('the card is valid', () => expect(validateCard(kros)).toEqual([]));

  test('counters from a spell on their creature: it is tapped, goaded and has trample', () => {
    const g = start('precombatMain');
    g.act(0).cast(BOON, { pay: true, targets: ['theirs'] });
    g.passAll();
    g.expect.counters('theirs', { '+1/+1': 2 });
    g.expect.tapped('theirs');
    g.expect.derived('theirs', { keywords: ['trample'] });
    expect(goaded(g)).toBe(true);
    g.expect.invariants();
  });

  test('trample lasts until your next turn (CR 500.1): it is gone when that turn begins', () => {
    const g = start('precombatMain');
    g.act(0).cast(BOON, { pay: true, targets: ['theirs'] });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(0);
    g.expect.derived('theirs', { keywords: [] });
  });

  test('counters on your own creature are no trigger', () => {
    const g = start('precombatMain');
    g.act(0).cast(BOON, { pay: true, targets: ['mine'] });
    g.passAll();
    g.expect.counters('mine', { '+1/+1': 2 });
    g.expect.tapped('mine', false);
    expect(goaded(g)).toBe(false);
  });

  test('the shield counter of the upkeep ability is such a counter', () => {
    const g = start('end');
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(0);
    g.passAll();
    g.expect.counters('theirs', { shield: 1 });
    g.expect.tapped('theirs');
    expect(goaded(g)).toBe(true);
  });
});

describe("Family's Favor: whenever you attack, a shield counter on an attacker, which draws when it connects", () => {
  const favor = real("Family's Favor");
  const start = () =>
    scenario()
      .define(favor)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(favor.name)
      .battlefield(BEARS, { label: 'bears' })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the card is valid', () => expect(validateCard(favor)).toEqual([]));

  test('the shield counter is removed by the granted ability as it deals combat damage to a player, and a card is drawn', () => {
    const g = start();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['bears']);
    // The only attacking creature is the only target.
    for (let guard = 0; guard < 4 && g.state.stack.length === 0; guard += 1) g.passAll();
    g.passAll();
    g.expect.counters('bears', { shield: 1 });
    g.advanceTo('combatDamage');
    for (let guard = 0; guard < 6 && g.state.seats[0]?.hand.length === 0; guard += 1) g.passAll();
    g.expect.counters('bears', {});
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });
});

describe('Aven Mimeomancer: a feather counter makes a creature a 3/1 with flying for as long as it has it', () => {
  const aven = real('Aven Mimeomancer');
  const EATER = 'Counter Eater';
  const PUTTER = 'Feather Putter';
  const eater = parsed(EATER, 'Instant', 'Remove all counters from target creature.', {
    manaCost: '{U}',
  });
  const putter = parsed(PUTTER, 'Instant', 'Put a feather counter on target creature.', {
    manaCost: '{U}',
  });
  const start = () =>
    scenario()
      .define(aven)
      .define(eater)
      .define(putter)
      .seat(0)
      .library(...LIBRARY)
      .hand(EATER, PUTTER)
      .battlefield('Island', { count: 2 })
      .battlefield(aven.name)
      .battlefield('Giant Spider', { label: 'spider' })
      .seat(1)
      .library(...LIBRARY)
      .at('end', { active: 1, turn: 2 })
      .build();

  test('the card is valid', () => expect(validateCard(aven)).toEqual([]));

  test('with the counter the creature is 3/1 with flying; without it, as it was', () => {
    const g = start();
    g.advanceTo('upkeep', { turn: 'next' });
    g.act(0).chooseTargets('spider');
    g.passAll();
    g.act(0).accept();
    g.expect.counters('spider', { feather: 1 });
    g.expect.pt('spider', 3, 1);
    g.expect.derived('spider', { keywords: ['reach', 'flying'] });
  });

  test('taking the counter away ends both effects for good, a counter put on again does not bring them back (CR 611.2b)', () => {
    const g = start();
    g.advanceTo('upkeep', { turn: 'next' });
    g.act(0).chooseTargets('spider');
    g.passAll();
    g.act(0).accept();
    g.expect.pt('spider', 3, 1);
    g.act(0).cast(EATER, { pay: true, targets: ['spider'] });
    g.passAll();
    g.expect.counters('spider', {});
    g.expect.pt('spider', 2, 4);
    g.expect.derived('spider', { keywords: ['reach'] });
    g.act(0).cast(PUTTER, { pay: true, targets: ['spider'] });
    g.passAll();
    g.expect.counters('spider', { feather: 1 });
    g.expect.pt('spider', 2, 4);
    g.expect.derived('spider', { keywords: ['reach'] });
    g.expect.invariants();
  });

  test('declining puts no counter and changes nothing', () => {
    const g = start();
    g.advanceTo('upkeep', { turn: 'next' });
    g.act(0).chooseTargets('spider');
    g.passAll();
    g.act(0).decline();
    g.expect.counters('spider', {});
    g.expect.pt('spider', 2, 4);
  });
});

describe('Declaration in Stone: exile the creature and the others of its controller with its name; they investigate for each nontoken one', () => {
  const declaration = real('Declaration in Stone');
  const start = () =>
    scenario()
      .define(declaration)
      .seat(0)
      .library(...LIBRARY)
      .hand(declaration.name)
      .pool('WWWW')
      .battlefield(VANILLA, { label: 'mine' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(VANILLA, { label: 'a' })
      .battlefield(VANILLA, { label: 'b' })
      .battlefield('SYNTHETIC Vanilla 3/3', { label: 'other' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the card is valid', () => expect(validateCard(declaration)).toEqual([]));

  test('both creatures of that name of the controller are exiled, not mine and not another name, and they get a Clue for each', () => {
    const g = start();
    g.act(0).cast(declaration.name, { pay: true, targets: ['a'] });
    g.passAll();
    g.expect.zone(VANILLA, 'exile', { seat: 1 });
    expect(g.find({ name: VANILLA, zone: 'battlefield', seat: 1 })).toHaveLength(0);
    expect(g.find({ name: VANILLA, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    expect(g.find({ name: 'SYNTHETIC Vanilla 3/3', zone: 'battlefield', seat: 1 })).toHaveLength(1);
    expect(g.find({ name: 'Clue', zone: 'battlefield', seat: 1 })).toHaveLength(2);
    expect(g.find({ name: 'Clue', zone: 'battlefield', seat: 0 })).toHaveLength(0);
    g.expect.invariants();
  });
});
