// "You may choose new targets for any number of other spells and/or abilities" (CR 115.7, 115.7d, 115.7e, 115.7f; Boltbender's effect): for each other spell or ability on the stack with
// a target, from the top down, the controller of the resolving effect may leave its targets as they are or choose new legal ones. SYNTHETIC cards.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { applyAction, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { targetsDecision } from './pending-helpers';

const WAVE = 'SYNTHETIC Redirect Wave'; // {U}{U} instant: you may choose new targets for any number of other spells and/or abilities
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const SPLIT = 'SYNTHETIC Split Bolt'; // creature target t1 and any other target t2 (a fixture)
const CLEAN = 'SYNTHETIC Clean Kill';
const wave = singleFace({
  name: WAVE,
  manaCost: ['U', 'U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'SYNTHETIC: You may choose new targets for any number of other spells and/or abilities.',
  spell: { effect: { kind: 'chooseNewTargets' } },
});
const cleanKill = singleFace({
  name: CLEAN,
  manaCost: ['B'],
  types: ['instant'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'SYNTHETIC: Destroy target nonartifact creature.',
  spell: {
    targets: [
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: { zone: 'battlefield', types: ['creature'], notTypes: ['artifact'] },
        },
      },
    ],
    effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
  },
});

const FILLER = Array.from({ length: 8 }, () => 'Plains');
const targetsOf = (g: ScenarioGame, name: string) =>
  g.find({ name, zone: 'stack' })[0]?.stack?.chosenTargets ?? [];

function game(seats: 2 | 3 | 4 = 3) {
  let b = scenario({ seats })
    .seat(0)
    .define(wave)
    .define(cleanKill)
    .library(...FILLER)
    .hand(BOLT, SPLIT, CLEAN, WAVE)
    .battlefield('Mountain', { count: 4 })
    .battlefield('Swamp', { count: 2 })
    .battlefield('Island', { count: 2 })
    .battlefield(BEARS)
    .seat(1)
    .library(...FILLER)
    .battlefield(BEARS);
  if (seats > 2) {
    b = b
      .seat(2)
      .library(...FILLER)
      .battlefield(BEARS);
  }
  if (seats > 3) b = b.seat(3).library(...FILLER);
  return b.build();
}

describe('the card is valid', () => {
  test('validateCard accepts chooseNewTargets', () => {
    expect(validateCard(wave)).toEqual([]);
  });
});

describe('new targets for another spell (CR 115.7d)', () => {
  test('the controller of the effect changes the target of a spell to another player; it resolves on the new target', () => {
    const g = game();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(WAVE, { pay: true });
    g.passAll();
    const d = targetsDecision(g);
    expect(d.forCopy).toBe(true);
    expect(d.subject).toBe(g.id({ name: BOLT, zone: 'stack' }));
    expect(d.seat).toBe(0);
    expect(d.current).toEqual([{ kind: 'player', seat: 1, specId: 't1' }]);
    const mark = g.mark();
    g.act(0).chooseTargets({ player: 2 });
    expect(targetsOf(g, BOLT)).toEqual([{ kind: 'player', seat: 2, specId: 't1' }]);
    expect(g.eventsSince(mark)).toContainEqual(
      expect.objectContaining({ kind: 'targetChanged', seat: 0 }),
    );
    g.passAll();
    g.expect.life(2, 37);
    g.expect.life(1, 40);
    g.expect.invariants();
  });

  test('answering with the target it has leaves it as it is, with no change event', () => {
    const g = game();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(WAVE, { pay: true });
    g.passAll();
    const mark = g.mark();
    g.act(0).chooseTargets({ player: 1 });
    expect(targetsOf(g, BOLT)).toEqual([{ kind: 'player', seat: 1, specId: 't1' }]);
    expect(g.eventsSince(mark).some((e) => e.kind === 'targetChanged')).toBe(false);
    g.passAll();
    g.expect.life(1, 37);
  });

  test('a new target must be legal: a spell that wants a nonartifact creature is offered only creatures, and a player is refused', () => {
    const g = game();
    g.act(0).cast(CLEAN, { targets: [{ name: BEARS, seat: 1 }], pay: true });
    g.act(0).cast(WAVE, { pay: true });
    g.passAll();
    const d = targetsDecision(g);
    expect(d.specs[0]?.legal.every((t) => t.kind === 'object')).toBe(true);
    const refused = applyAction(g.state, 0, {
      kind: 'chooseTargets',
      targets: [{ kind: 'player', seat: 2, specId: 't1' }],
    });
    expect(refused.ok).toBe(false);
    g.act(0).chooseTargets({ name: BEARS, seat: 2 });
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 2 })).toHaveLength(0);
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 1 })).toHaveLength(1);
    g.expect.invariants();
  });

  test('a spell with two targets: one can change and the other stay (CR 115.7d, 115.7e)', () => {
    const g = game();
    g.act(0).cast(SPLIT, { targets: [{ name: BEARS, seat: 1 }, { player: 1 }], pay: true });
    g.act(0).cast(WAVE, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ name: BEARS, seat: 1 }, { player: 2 });
    const now = targetsOf(g, SPLIT);
    expect(now[0]?.kind).toBe('object');
    expect(now[1]).toEqual({ kind: 'player', seat: 2, specId: 't2' });
    g.expect.invariants();
  });

  test('two spells on the stack: asked for the top one first, then the next, each on its own', () => {
    const g = game();
    g.act(0).cast(CLEAN, { targets: [{ name: BEARS, seat: 1 }], pay: true });
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(WAVE, { pay: true });
    g.passAll();
    expect(targetsDecision(g).subject).toBe(g.id({ name: BOLT, zone: 'stack' }));
    g.act(0).chooseTargets({ player: 2 });
    expect(targetsDecision(g).subject).toBe(g.id({ name: CLEAN, zone: 'stack' }));
    g.act(0).chooseTargets({ name: BEARS, seat: 1 });
    expect(g.state.pending?.kind).toBe('priority');
    expect(targetsOf(g, BOLT)).toEqual([{ kind: 'player', seat: 2, specId: 't1' }]);
    g.expect.invariants();
  });

  test('with no other spell or ability that has a target, nothing is asked', () => {
    const g = game();
    g.act(0).cast(WAVE, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.invariants();
  });

  test('at four seats every other player is a legal new target, and only the controller of the effect answers', () => {
    const g = game(4);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(WAVE, { pay: true });
    g.passAll();
    const d = targetsDecision(g);
    const seats = d.specs[0]?.legal.flatMap((t) => (t.kind === 'player' ? [t.seat] : []));
    expect(seats).toEqual([0, 1, 2, 3]);
    const other = applyAction(g.state, 1, {
      kind: 'chooseTargets',
      targets: [{ kind: 'player', seat: 3, specId: 't1' }],
    });
    expect(other.ok).toBe(false);
    g.act(0).chooseTargets({ player: 3 });
    g.passAll();
    g.expect.life(3, 37);
  });
});

const MARINER = 'SYNTHETIC Watchful Mariner';
const mariner = singleFace({
  name: MARINER,
  manaCost: ['1', 'U'],
  types: ['creature'],
  subtypes: ['Merfolk'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 1,
  toughness: 1,
  oracleText:
    'Whenever you or a permanent you control becomes the target of a spell or ability an opponent controls, you gain 1 life.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'becomesTarget', what: { controller: 'you' }, by: 'opponent', orYou: true },
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
    },
  ],
});

describe('a new player target becomes a target (CR 115.7d, 115.7b)', () => {
  test('the mariner card is valid', () => {
    expect(validateCard(mariner)).toEqual([]);
  });

  test('a player chosen as the new target becomes the target, and their "whenever you become the target" triggers', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(wave)
      .define(mariner)
      .library(...FILLER)
      .hand(BOLT, WAVE)
      .battlefield('Mountain')
      .battlefield('Island', { count: 2 })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .battlefield(MARINER)
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(WAVE, { pay: true });
    g.passAll();
    const mark = g.mark();
    g.act(0).chooseTargets({ player: 2 });
    g.expect.eventLog([{ kind: 'playerBecameTarget', player: 2 }], { since: mark });
    while (g.state.stack.length > 0) g.passAll();
    // The mariner's 1 life, then Lightning Bolt's 3 damage.
    g.expect.life(2, 38);
    g.expect.life(1, 40);
    g.expect.invariants();
  });

  test('a player target left as it is does not become a target again', () => {
    const g = game();
    g.act(0).cast(SPLIT, { targets: [{ name: BEARS, seat: 1 }, { player: 1 }], pay: true });
    g.act(0).cast(WAVE, { pay: true });
    g.passAll();
    const mark = g.mark();
    // The creature target changes; the player target stays.
    g.act(0).chooseTargets({ name: BEARS, seat: 2 }, { player: 1 });
    g.expect.noEvent({ kind: 'playerBecameTarget' }, { since: mark });
    g.expect.eventLog([{ kind: 'becameTarget', object: g.id({ name: BEARS, seat: 2 }) }], {
      since: mark,
    });
    g.expect.invariants();
  });
});
