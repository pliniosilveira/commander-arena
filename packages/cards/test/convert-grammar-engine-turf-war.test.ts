// Turf War: "When this enchantment enters, for each player, put a contested counter on target land that player controls. // Whenever a creature deals combat damage to a player, if that
// player controls one or more lands with contested counters on them, that creature's controller gains control of one of those lands of their choice and untaps it." The REAL Oracle text (the
// golden corpus) goes through the grammar with no override and is played on three and four seats. Pins: CR 115.1, 601.2c, 603.3d (a target for each player who controls a legal land,
// each of that player's own, chosen as the trigger goes on the stack), CR 122.1 (the counter), CR 510.2 and 603.2 (each creature that deals combat damage triggers on its own), CR 603.4
// (the intervening "if" is read as the ability triggers and again as it resolves), CR 608.2d (the controller of the creature chooses as it resolves), CR 613.1b and 611.2a (control with no
// duration), CR 701.26a (untap), CR 108.4 and 110.2 (the creature's controller, not the controller of the enchantment, gains control; the counter stays on the land).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const TURF = real('Turf War');
const BEARS = 'Grizzly Bears';
const WALKER = parsed('SYNTHETIC Turf Walker', 'Planeswalker — Test', '', { loyalty: '5' });
const FILLER = Array.from({ length: 8 }, () => 'Island');
const C = 'contested';

describe('Turf War: the lowering', () => {
  test('the card is valid and reads as the engine runs it', () => {
    expect(validateCard(TURF)).toEqual([]);
    const [enters, damage] = TURF.faces[0]?.abilities ?? [];
    expect(enters).toMatchObject({
      kind: 'triggered',
      targets: [{ anyNumber: true, differentControllers: true, everyController: true }],
      effect: { kind: 'addCounters', counter: C, count: 1 },
    });
    expect(damage).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'dealsCombatDamage', to: 'player' },
      interveningIf: {
        kind: 'triggerPlayerControlsAtLeast',
        filter: { types: ['land'], hasCounter: C },
        count: 1,
      },
    });
  });
});

/** Four seats; seat 0 casts Turf War with five Mountains; seats 0, 1 and 2 have lands to target, seat 3 has none. */
const entering = () =>
  scenario({ seats: 4 })
    .define(TURF)
    .seat(0)
    .hand(TURF.name)
    .library(...FILLER)
    .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain')
    .battlefield('Forest', { label: 'f0' })
    .seat(1)
    .library(...FILLER)
    .battlefield('Island', { label: 'i1' })
    .battlefield('Swamp', { label: 's1' })
    .seat(2)
    .library(...FILLER)
    .battlefield('Plains', { label: 'p2' })
    .seat(3)
    .library(...FILLER)
    .battlefield(BEARS, { label: 'b3' })
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('Turf War: entering', () => {
  test('each player who controls a land gets a counter on a land of their own; one without lands has no target (CR 115.1, 601.2c, 603.3d)', () => {
    const g = entering();
    g.act(0).cast(TURF.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets('f0', 'i1', 'p2');
    g.passAll();
    g.expect.counters('f0', { [C]: 1 });
    g.expect.counters('i1', { [C]: 1 });
    g.expect.counters('s1', {});
    g.expect.counters('p2', { [C]: 1 });
    g.expect.invariants();
  });

  test('a player with a choice of lands must have one chosen, and no player may have two', () => {
    const g = entering();
    g.act(0).cast(TURF.name, { pay: true });
    g.passAll();
    expect(() => g.act(0).chooseTargets('f0', 'i1')).toThrow();
    expect(() => g.act(0).chooseTargets('f0', 'i1', 's1', 'p2')).toThrow();
    expect(() => g.act(0).chooseTargets('f0', 'i1', 'b3')).toThrow();
    g.act(0).chooseTargets('f0', 's1', 'p2');
    g.passAll();
    g.expect.counters('s1', { [C]: 1 });
    g.expect.counters('i1', {});
  });
});

/** Turf War on the battlefield of seat 0; seat 2 has two contested lands, a plain land and a creature. It is the turn of `active`. */
const combat = (active: 1 | 2, contested = 2) => {
  const b = scenario({ seats: 3 })
    .define(TURF)
    .define(WALKER)
    .seat(0)
    .library(...FILLER)
    .battlefield(TURF.name)
    .battlefield('Mountain', { label: 'm0', counters: { [C]: 1 } })
    .seat(1)
    .library(...FILLER)
    .battlefield(BEARS, { label: 'a1' })
    .battlefield(BEARS, { label: 'a1b' })
    .seat(2)
    .library(...FILLER)
    .battlefield(WALKER.name)
    .battlefield('Plains', { label: 'plain2' })
    .battlefield(BEARS, { label: 'blocker2' });
  b.battlefield('Island', { label: 'c2a', tapped: true, counters: { [C]: 1 } });
  if (contested > 1) b.battlefield('Swamp', { label: 'c2b', counters: { [C]: 1 } });
  return b.at('precombatMain', { active, turn: 3 }).build();
};

type Game = ReturnType<typeof combat>;

/** Pass priority until the abilities that combat damage put on the stack have resolved, or a decision other than priority comes up. */
const settle = (g: Game) => {
  g.passAll();
  // Two creatures dealt damage together: their controller does not order the triggers, the controller of the enchantment does (CR 603.3b).
  if (g.state.pending?.kind === 'orderTriggers') {
    g.expect.pending('orderTriggers', 0);
    g.act(0).orderTriggers(0, 1);
  }
  for (let i = 0; i < 6 && g.state.stack.length > 0 && g.state.pending?.kind === 'priority'; i++) {
    g.passAll();
  }
};

/** The attackers are declared; the defending seat blocks nothing and combat damage is dealt, up to the first decision that is not priority. */
const unblocked = (g: Game, defender: 0 | 1 | 2) => {
  g.passAll();
  if (g.state.pending?.kind === 'declareBlockers') g.act(defender).noBlocks();
  settle(g);
};

describe('Turf War: combat damage to a player', () => {
  test('the creature’s controller, not the controller of the enchantment, chooses one of the lands and gains it, untapped; the counter stays (CR 608.2d, 613.1b, 701.26a)', () => {
    const g = combat(1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack('a1', { player: 2 });
    unblocked(g, 2);
    g.expect.pending('choosePermanent', 1);
    g.act(1).choosePermanents('c2a');
    g.expect.zone('Island', 'battlefield', { seat: 1 });
    g.expect.tapped('c2a', false);
    g.expect.counters('c2a', { [C]: 1 });
    // The others stay where they were: the plain land, the other contested land and the one of the enchantment's controller.
    g.expect.zone('Plains', 'battlefield', { seat: 2 });
    g.expect.zone('Swamp', 'battlefield', { seat: 2 });
    g.expect.zone('Mountain', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('only the lands with a contested counter of the player damaged are offered (not the plain land, not another player’s contested land)', () => {
    const g = combat(1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack('a1', { player: 2 });
    unblocked(g, 2);
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error('expected the choice of a permanent');
    expect(d.legal).toHaveLength(2);
    expect(() => g.act(1).choosePermanents('plain2')).toThrow();
    expect(() => g.act(1).choosePermanents('m0')).toThrow();
  });

  test('the creature of the controller of the enchantment works the same for that player (a creature of any player triggers)', () => {
    const g = scenario({ seats: 3 })
      .define(TURF)
      .seat(0)
      .library(...FILLER)
      .battlefield(TURF.name)
      .battlefield(BEARS, { label: 'a0' })
      .seat(1)
      .library(...FILLER)
      .battlefield('Island', { label: 'c1', counters: { [C]: 1 } })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('a0', { player: 1 });
    g.passAll();
    settle(g as never);
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents('c1');
    g.expect.zone('Island', 'battlefield', { seat: 0 });
  });

  test('a player who controls no contested land is hit for nothing: nothing triggers (CR 603.4)', () => {
    const g = combat(2);
    g.advanceTo('declareAttackers', { attack: false });
    // Seat 2 attacks seat 1, who controls no contested land.
    g.act(2).attack('blocker2', { player: 1 });
    const mark = g.mark();
    unblocked(g, 1);
    // The ability did not even trigger: the intervening "if" is false as the damage is dealt (CR 603.4), whatever the other players control.
    g.expect.noEvent({ kind: 'abilityTriggered' }, { since: mark });
    expect(g.state.stack).toHaveLength(0);
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.zone('Mountain', 'battlefield', { seat: 0 });
    g.expect.zone('Island', 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('damage to a creature (a blocked attacker) or to a planeswalker does not trigger', () => {
    const blocked = combat(1);
    blocked.advanceTo('declareAttackers', { attack: false });
    blocked.act(1).attack('a1', { player: 2 });
    blocked.passAll();
    blocked.act(2).declareBlockers([{ blocker: 'blocker2', attacker: 'a1' }]);
    settle(blocked);
    expect(blocked.state.pending?.kind).not.toBe('choosePermanent');
    blocked.expect.zone('Island', 'battlefield', { seat: 2 });

    const walker = combat(1);
    walker.advanceTo('declareAttackers', { attack: false });
    walker.act(1).attack('a1', WALKER.name);
    walker.passAll();
    walker.act(2).noBlocks();
    settle(walker);
    expect(walker.state.pending?.kind).not.toBe('choosePermanent');
    walker.expect.zone('Island', 'battlefield', { seat: 2 });
    walker.expect.zone('Swamp', 'battlefield', { seat: 2 });
  });

  test('two creatures dealing combat damage together trigger separately: each gains a land, and a land taken is no longer there for the other (CR 603.2, 603.4)', () => {
    const g = combat(1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack(['a1', 'a1b'], { player: 2 });
    unblocked(g, 2);
    g.expect.pending('choosePermanent', 1);
    g.act(1).choosePermanents('c2a');
    settle(g);
    g.expect.pending('choosePermanent', 1);
    g.act(1).choosePermanents('c2b');
    g.expect.zone('Island', 'battlefield', { seat: 1 });
    g.expect.zone('Swamp', 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('with one contested land left for two triggers, the second one does nothing: the intervening "if" is read again as it resolves (CR 603.4)', () => {
    const g = combat(1, 1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack(['a1', 'a1b'], { player: 2 });
    unblocked(g, 2);
    g.expect.pending('choosePermanent', 1);
    g.act(1).choosePermanents('c2a');
    settle(g);
    expect(g.state.stack).toHaveLength(0);
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.zone('Island', 'battlefield', { seat: 1 });
    g.expect.zone('Plains', 'battlefield', { seat: 2 });
    g.expect.invariants();
  });
});
