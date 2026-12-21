// The damage group of the Psemilla deck (issue 1165): Harsh Judgment, Saving Grace and Temporal Isolation, read from their REAL Oracle text (the golden corpus) through the
// grammar with no override, and run by the engine as the parser wrote them, at three seats. Pins: CR 614.9 (redirection effects: to the controller of a spell's source, to the
// creature an Aura was attached to as its ability resolved), CR 615.1 (the damage an enchanted creature would deal is prevented), CR 607.2d (the chosen color), CR 514.2.
// The engine's own cases are in `packages/engine/test/scenario-xx-psemilla-damage.test.ts`.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const JUDGMENT = 'Harsh Judgment';
const GRACE = 'Saving Grace';
const ISOLATION = 'Temporal Isolation';
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const LIB = Array.from({ length: 8 }, () => 'Plains');

describe('the real cards import as supported, with the AST the engine runs', () => {
  test('Harsh Judgment: a color chosen as it enters, and damage of a spell of that color to you dealt to its controller', () => {
    const def = real(JUDGMENT);
    expect(validateCard(def)).toEqual([]);
    expect(def.faces[0]?.abilities[1]).toEqual({
      kind: 'replacement',
      replacement: {
        kind: 'redirectDamage',
        you: true,
        to: 'sourceController',
        sources: {
          zone: 'stack',
          stackKind: 'spell',
          chosenColor: true,
          anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
        },
      },
    });
  });

  test('Saving Grace: an enters trigger that redirects the damage of the turn to the enchanted creature', () => {
    const def = real(GRACE);
    expect(validateCard(def)).toEqual([]);
    expect(def.faces[0]?.abilities[2]).toEqual({
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: { kind: 'redirectDamageTo', to: { kind: 'attached' }, duration: 'untilEndOfTurn' },
    });
  });

  test('Temporal Isolation: shadow, and the damage the enchanted creature would deal is prevented', () => {
    const def = real(ISOLATION);
    expect(validateCard(def)).toEqual([]);
    expect(def.faces[0]?.abilities[3]).toEqual({
      kind: 'static',
      static: { kind: 'preventDamageAround', scope: 'all', events: 'dealtByAttached' },
    });
  });
});

describe('the real cards in a game (three seats)', () => {
  test('Harsh Judgment on red: a Lightning Bolt at its controller hits the player who cast it', () => {
    const g = scenario({ seats: 3 })
      .define(real(JUDGMENT))
      .seat(0)
      .library(...LIB)
      .battlefield(JUDGMENT, { chosen: { color: 'R' } })
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .battlefield('Mountain')
      .hand(BOLT)
      .at('precombatMain', { active: 2 })
      .build();
    g.act(2).cast(BOLT, { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.life(1, 40);
    g.expect.life(2, 37);
  });

  test('Saving Grace cast with flash: Bolts at its controller and at their other creature hit the enchanted creature', () => {
    const g = scenario({ seats: 3 })
      .define(real(GRACE))
      .seat(0)
      .library(...LIB)
      .battlefield('Plains', 'Plains')
      .battlefield(BEARS, { label: 'other' })
      .battlefield(BEARS, { label: 'host' })
      .hand(GRACE)
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .battlefield('Mountain', 'Mountain')
      .hand(BOLT, BOLT)
      .at('precombatMain', { active: 2 })
      .build();
    g.act(2).pass();
    g.act(0).cast(GRACE, { pay: true, targets: ['host'] });
    g.passAll();
    expect(g.state.stack).toEqual([]);
    const host = g.id('host');
    const other = g.id('other');
    g.act(2).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    g.expect.life(0, 40);
    expect(g.state.objects[host]?.damage).toBe(3);
    g.act(2).cast(`${BOLT}[0]`, { pay: true, targets: ['other'] });
    g.passAll();
    expect(g.state.objects[other]?.damage).toBe(0);
    // A 2/5 dealt 6: it dies, and the Aura with it.
    expect(g.state.objects[host]).toBeUndefined();
    g.expect.zone(GRACE, 'graveyard', { seat: 0 });
  });

  test('Temporal Isolation on an attacker: its combat damage is prevented', () => {
    const g = scenario({ seats: 3 })
      .define(real(ISOLATION))
      .seat(0)
      .library(...LIB)
      .battlefield(BEARS, { label: 'b' })
      .seat(1)
      .library(...LIB)
      .battlefield(ISOLATION, { attachedTo: 'b' })
      .seat(2)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'b', target: { player: 2 } }]);
    g.advanceTo('endOfCombat');
    g.expect.life(2, 40);
  });
});
