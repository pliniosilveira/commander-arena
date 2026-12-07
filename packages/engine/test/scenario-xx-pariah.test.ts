// Damage redirected to the enchanted permanent (CR 614.9, 616.1, 614.5, 120.3): the SYNTHETIC Pariah plays the Oracle wording of the Aura,
// "All damage that would be dealt to you is dealt to enchanted creature instead". The enchanted creature may be controlled by another
// player, and the effect is for the controller of the Aura alone: the 3-seat cases pin that no other seat is covered.
import { describe, expect, test } from 'vitest';
import { type GameEvent, syntheticCard, validateCard } from '../src/index';
import { scenario, type TargetRef } from '../src/testing/index';
import { chooseOptionDecision } from './pending-helpers';

const PARIAH = 'SYNTHETIC Pariah';
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const V33 = 'SYNTHETIC Vanilla 3/3';
const TOISE = 'SYNTHETIC Ancient Adamantoise';

const ofKind = <K extends GameEvent['kind']>(events: readonly GameEvent[], kind: K) =>
  events.filter((e): e is Extract<GameEvent, { kind: K }> => e.kind === kind);
const at = (seat: 0 | 1 | 2): TargetRef[] => [{ player: seat }];
const MOUNTAINS = ['Mountain', 'Mountain', 'Mountain'] as const;

test('the fixture is a valid Aura', () => {
  expect(validateCard(syntheticCard(PARIAH))).toEqual([]);
});

describe('two seats: Pariah of seat 0 on a creature of seat 1', () => {
  const table = () =>
    scenario()
      .seat(0)
      .battlefield(PARIAH, { attachedTo: BEARS })
      .seat(1)
      .battlefield(BEARS, ...MOUNTAINS)
      .hand(BOLT)
      .at('precombatMain', { active: 1 })
      .build();

  test('damage to the controller of the Aura is dealt to the enchanted creature of another player', () => {
    const g = table();
    const bears = g.id(BEARS);
    const mark = g.mark();
    g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: at(0) });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    expect(ofKind(g.eventsSince(mark), 'damageRedirected')[0]).toMatchObject({
      from: { kind: 'player', seat: 0 },
      to: { kind: 'object', id: bears },
      amount: 3,
      combat: false,
    });
  });

  test('damage to the controller of the enchanted creature is not redirected', () => {
    const g = table();
    const mark = g.mark();
    g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: at(1) });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    expect(ofKind(g.eventsSince(mark), 'damageRedirected')).toEqual([]);
  });

  test('combat damage dealt to the controller of the Aura stays combat damage dealt to the creature', () => {
    const g = scenario()
      .seat(0)
      .battlefield(PARIAH, { attachedTo: TOISE })
      .seat(1)
      .battlefield(TOISE, V33)
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers');
    const mark = g.mark();
    g.act(1).attack([V33]);
    g.advanceTo('endOfCombat');
    g.expect.life(0, 40);
    expect(ofKind(g.eventsSince(mark), 'damageRedirected')[0]).toMatchObject({
      to: { kind: 'object', id: g.id(TOISE) },
      amount: 3,
      combat: true,
    });
  });

  test('the Aura does nothing when it is not attached to anything', () => {
    const g = scenario()
      .seat(0)
      .battlefield(PARIAH)
      .seat(1)
      .battlefield(BEARS, ...MOUNTAINS)
      .hand(BOLT)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: at(0) });
    g.passAll();
    g.expect.life(0, 37);
  });

  test('two Auras of the player: the affected player chooses which creature gets the damage, once', () => {
    const g = scenario()
      .seat(0)
      .battlefield(PARIAH, { label: 'p1', attachedTo: 'a' })
      .battlefield(PARIAH, { label: 'p2', attachedTo: 'b' })
      .seat(1)
      .battlefield(BEARS, { label: 'a' })
      .battlefield(V33, { label: 'b' })
      .battlefield(...MOUNTAINS)
      .hand(BOLT)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: at(0) });
    g.passAll();
    const d = chooseOptionDecision(g);
    expect(d.seat).toBe(0);
    expect(d.replacement?.choices.map((c) => c.kind)).toEqual(['redirect', 'redirect']);
    g.act(0).chooseOption(d.options[1] ?? '');
    g.expect.life(0, 40);
    // The other Aura does not apply again to the damage now dealt to a creature (CR 614.5; it covers its controller only).
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone(V33, 'graveyard', { seat: 1 });
  });
});

describe('three seats: only the controller of the Aura is covered', () => {
  test('damage to seat 0 goes to the creature of seat 1; damage to seat 1 is dealt to it', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(PARIAH, { attachedTo: BEARS })
      .seat(1)
      .battlefield(BEARS)
      .seat(2)
      .battlefield(...MOUNTAINS, ...MOUNTAINS)
      .hand(BOLT, BOLT)
      .at('precombatMain', { active: 2 })
      .build();
    const mark = g.mark();
    g.act(2).cast(`${BOLT}[0]`, { pay: true, targets: at(0) });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    expect(ofKind(g.eventsSince(mark), 'damageRedirected')).toHaveLength(1);
    const mark2 = g.mark();
    g.act(2).cast(`${BOLT}[0]`, { pay: true, targets: at(1) });
    g.passAll();
    g.expect.life(1, 37);
    expect(ofKind(g.eventsSince(mark2), 'damageRedirected')).toEqual([]);
  });

  test('damage to seat 2, a third player, is not redirected', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(PARIAH, { attachedTo: BEARS })
      .seat(1)
      .battlefield(BEARS, ...MOUNTAINS)
      .hand(BOLT)
      .seat(2)
      .at('precombatMain', { active: 1 })
      .build();
    const mark = g.mark();
    g.act(1).cast(`${BOLT}[0]`, { pay: true, targets: at(2) });
    g.passAll();
    g.expect.life(2, 37);
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    expect(ofKind(g.eventsSince(mark), 'damageRedirected')).toEqual([]);
  });
});
