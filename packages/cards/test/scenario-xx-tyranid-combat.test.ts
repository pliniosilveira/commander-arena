// Tyranid Swarm deck, combat group: Lictor, Ravener, Mawloc and Trygon Prime read from their real Oracle text and run by the engine at three seats.
// Pins: CR 400.7 and 110.2 (what entered under whose control this turn, read from the turn log), CR 603.4 (an intervening "if" is checked as the
// ability triggers and as it resolves), CR 701.14 (Fight), CR 614.1a and 614.6 (a replacement effect: exile instead of dying), CR 700.4 (Dies), CR 508.1 and 509.1b (attackers, and a creature that can't be blocked), CR 608.2c ("that creature" is what the ability named).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const LICTOR = real('Lictor');
const MAWLOC = real('Mawloc');
const TRYGON = real('Trygon Prime');
const RAVENER = real('Ravener');
const FILLER = Array.from({ length: 14 }, () => 'Forest');

function board(
  extra: (b: ReturnType<typeof scenario>) => void,
  opts: { active: number; seats?: number },
): ScenarioGame {
  const seats = opts.seats ?? 3;
  const b = scenario({ seats }).define(LICTOR).define(MAWLOC).define(TRYGON).define(RAVENER);
  for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
  extra(b);
  return b.at('precombatMain', { active: opts.active, turn: 3 }).build();
}

describe('Lictor: "if a creature entered the battlefield under an opponent\'s control this turn"', () => {
  test('the lowering reads an enteredThisTurn condition for an opponent', () => {
    const trigger = LICTOR.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(JSON.stringify(trigger)).toContain('"opponent":true');
  });

  test("an opponent's creature entered (the third seat's): the token is created", () => {
    const g = board(
      (b) => {
        b.seat(0).hand(LICTOR.name).battlefield('Forest', 'Forest', 'Forest', 'Forest');
        b.seat(2).hand('Grizzly Bears').battlefield('Forest', 'Forest');
      },
      { active: 2 },
    );
    g.act(2).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.act(2).pass(); // seat 0 has priority in seat 2's main phase
    g.act(0).cast(LICTOR.name, { pay: true });
    g.passAll();
    g.expect.zone('Tyranid Warrior', 'battlefield', { seat: 0 });
    g.expect.pt('Tyranid Warrior', 3, 3);
    g.expect.derived('Tyranid Warrior', { keywords: ['trample'] });
  });

  test('only my own creature entered: no token', () => {
    const g = board(
      (b) => {
        b.seat(0)
          .hand(LICTOR.name, 'Grizzly Bears')
          .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest');
      },
      { active: 0 },
    );
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.act(0).cast(LICTOR.name, { pay: true });
    g.passAll();
    g.expect.noObject('Tyranid Warrior');
  });

  test('a creature that entered under an opponent and left again still counts (CR 400.7)', () => {
    const g = board(
      (b) => {
        b.seat(0)
          .hand(LICTOR.name, 'Lightning Bolt')
          .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Mountain');
        b.seat(1).hand('Grizzly Bears').battlefield('Forest', 'Forest');
      },
      { active: 1 },
    );
    g.act(1).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast('Lightning Bolt', { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.noObject('Grizzly Bears', { zone: 'battlefield' });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(LICTOR.name, { pay: true });
    g.passAll();
    g.expect.zone('Tyranid Warrior', 'battlefield', { seat: 0 });
  });
});

describe('Mawloc: "it fights up to one target creature an opponent controls. If that creature would die this turn, exile it instead."', () => {
  const mawlocGame = () =>
    board(
      (b) => {
        b.seat(0)
          .hand(MAWLOC.name, 'Lightning Bolt')
          .battlefield('Mountain', 'Mountain', 'Forest', 'Forest', 'Forest');
        b.seat(1).battlefield('Grizzly Bears');
        b.seat(2).battlefield('Serra Angel');
      },
      { active: 0 },
    );

  test('the lowering is a fight followed by the exile mark of the same target', () => {
    const trigger = MAWLOC.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'fight', fighters: { kind: 'this' }, against: { kind: 'target', id: 't1' } },
          { kind: 'exileIfDiesThisTurn', objects: { kind: 'target', id: 't1' } },
        ],
      },
    });
  });

  test('the creature it kills in the fight is exiled, not put into a graveyard', () => {
    const g = mawlocGame();
    g.act(0).cast(MAWLOC.name, { x: 1, pay: true });
    g.passAll();
    g.act(0).chooseTargets('Grizzly Bears');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'exile', { seat: 1 });
    g.expect.noObject('Grizzly Bears', { zone: 'graveyard' });
    g.expect.zone(MAWLOC.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a creature that survives the fight is exiled if it dies later this turn, though Mawloc is gone (ruling)', () => {
    const g = mawlocGame();
    g.act(0).cast(MAWLOC.name, { x: 0, pay: true });
    g.passAll();
    g.act(0).chooseTargets('Serra Angel');
    g.passAll();
    // A 2/2 fights a 4/4: Mawloc dies, the Angel has 2 damage.
    g.expect.zone(MAWLOC.name, 'graveyard', { seat: 0 });
    g.expect.zone('Serra Angel', 'battlefield', { seat: 2 });
    g.act(0).cast('Lightning Bolt', { targets: ['Serra Angel'], pay: true });
    g.passAll();
    g.expect.zone('Serra Angel', 'exile', { seat: 2 });
    g.expect.invariants();
  });

  test('with no target chosen nothing fights and nothing is marked', () => {
    const g = mawlocGame();
    g.act(0).cast(MAWLOC.name, { x: 0, pay: true });
    g.passAll();
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1 });
    g.act(0).cast('Lightning Bolt', { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
  });
});

/** Whether the declare blockers decision lists `blocker` as able to block `attacker` (the scenario helper cannot name an opponent at three seats). */
function canBlock(g: ScenarioGame, blocker: string, attacker: string): boolean {
  const d = g.state.pending;
  if (d?.kind !== 'declareBlockers') throw new Error('no declareBlockers decision');
  return (
    d.candidates.find((c) => c.blocker === g.id(blocker))?.canBlock.includes(g.id(attacker)) ??
    false
  );
}

describe('Trygon Prime: "put a +1/+1 counter on it and a +1/+1 counter on up to one other target attacking creature. That creature can\'t be blocked this turn."', () => {
  const attackGame = () =>
    board(
      (b) => {
        b.seat(0).battlefield(TRYGON.name, 'Grizzly Bears', 'Llanowar Elves');
        b.seat(1).battlefield('Wall of Stone', 'Serra Angel');
      },
      { active: 0 },
    );

  test('the lowering: a counter on the creature, one on the target, then the restriction of the same target', () => {
    const trigger = TRYGON.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      kind: 'triggered',
      targets: [{ id: 't1', min: 0, max: 1 }],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count: 1 },
          { kind: 'addCounters', objects: { kind: 'target', id: 't1' }, counter: '+1/+1' },
          { kind: 'restrict', objects: { kind: 'target', id: 't1' }, restriction: 'cantBeBlocked' },
        ],
      },
    });
  });

  test('another attacker gets a counter and can no longer be blocked, Trygon gets one and can be blocked', () => {
    const g = attackGame();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([TRYGON.name, 'Grizzly Bears'], { player: 1 });
    g.act(0).chooseTargets('Grizzly Bears');
    g.passAll();
    g.advanceTo('declareBlockers', { block: false });
    g.expect.counters(TRYGON.name, { '+1/+1': 1 });
    g.expect.counters('Grizzly Bears', { '+1/+1': 1 });
    g.expect.pt('Grizzly Bears', 3, 3);
    expect(canBlock(g, 'Wall of Stone', 'Grizzly Bears')).toBe(false);
    expect(canBlock(g, 'Serra Angel', 'Grizzly Bears')).toBe(false);
    expect(canBlock(g, 'Wall of Stone', TRYGON.name)).toBe(true);
    g.expect.invariants();
  });

  test('with no target Trygon still gets its counter, and nothing else is changed', () => {
    const g = attackGame();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([TRYGON.name, 'Grizzly Bears'], { player: 1 });
    g.act(0).chooseTargets();
    g.passAll();
    g.advanceTo('declareBlockers', { block: false });
    g.expect.counters(TRYGON.name, { '+1/+1': 1 });
    g.expect.counters('Grizzly Bears', {});
    expect(canBlock(g, 'Wall of Stone', 'Grizzly Bears')).toBe(true);
    expect(canBlock(g, 'Wall of Stone', TRYGON.name)).toBe(true);
  });

  test('a creature that is not attacking is not a target: the ability has none', () => {
    const g = attackGame();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([TRYGON.name], { player: 1 });
    // No other creature attacks, so the "up to one" slot has nothing to choose and the ability goes on the stack with no target.
    g.passAll();
    g.expect.counters(TRYGON.name, { '+1/+1': 1 });
    g.expect.counters('Grizzly Bears', {});
  });
});

describe('Ravener: "target creature attacks target opponent this turn if able."', () => {
  const ravenerGame = () =>
    board(
      (b) => {
        b.seat(0).hand(RAVENER.name).battlefield('Island', 'Forest');
        b.seat(1).battlefield('Grizzly Bears');
      },
      { active: 1 },
    );

  test('the lowering: the requirement lasts this turn and names a second target, the player', () => {
    const trigger = RAVENER.faces[0]?.abilities.find(
      (a) => a.kind === 'triggered' && a.trigger.kind === 'entersBattlefield',
    );
    expect(trigger).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'requireObjectsAttackPlayer',
        objects: { kind: 'target', id: 't1' },
        player: { kind: 'target', id: 't2' },
        duration: 'untilEndOfTurn',
      },
    });
  });

  test("an opponent's creature must attack the chosen third player, not me, and may not stay home", () => {
    const g = ravenerGame();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(RAVENER.name, { x: 0, pay: true });
    g.passAll();
    g.act(0).chooseTargets('Grizzly Bears', { player: 2 });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.act(1).try.declareAttackers([]).ok).toBe(false);
    expect(
      g.act(1).try.declareAttackers([{ attacker: 'Grizzly Bears', target: { player: 0 } }]).ok,
    ).toBe(false);
    expect(
      g.act(1).try.declareAttackers([{ attacker: 'Grizzly Bears', target: { player: 2 } }]).ok,
    ).toBe(true);
  });

  test('the requirement ends with the turn: the next turn the creature may stay home', () => {
    const g = ravenerGame();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(RAVENER.name, { x: 0, pay: true });
    g.passAll();
    g.act(0).chooseTargets('Grizzly Bears', { player: 2 });
    g.passAll();
    g.advanceTo('declareAttackers', { turn: 'next' });
    expect(g.state.continuousEffects.some((e) => e.change.kind === 'mustAttackPlayer')).toBe(false);
  });
});
