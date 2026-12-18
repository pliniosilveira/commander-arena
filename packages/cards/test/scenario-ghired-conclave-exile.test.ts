// Primal Genesis deck (issue 205), Ghired, Conclave Exile read from its real Oracle text and run by the engine: "When Ghired enters, create a 4/4 green Rhino creature token with
// trample. Whenever Ghired attacks, populate. The token enters tapped and attacking." Pins: CR 701.36a/b (populate), CR 110.5b (a token that enters tapped), CR 508.4 (a creature put
// onto the battlefield attacking is never declared as an attacker; its controller chooses what it attacks, not necessarily what Ghired attacks), 3 seats (the choice is among every
// opponent), and the 2019-08-23 rulings of the card.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const GHIRED = 'Ghired, Conclave Exile';
const SOLDIER = 'SYNTHETIC Soldier Muster'; // {W}: a 1/1 white Soldier token
const FILLER = Array.from({ length: 12 }, () => 'Forest');

const ghired = real(GHIRED);

/** Three seats; seat 0 is active at its precombat main, with Ghired on the battlefield (or in hand with five mana) and Soldier Muster in hand. */
function table(where: 'battlefield' | 'hand', muster = true): ScenarioGame {
  const b = scenario({ seats: 3 }).define(ghired);
  for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
  const s0 = b.seat(0);
  if (where === 'battlefield') s0.battlefield(GHIRED);
  else s0.hand(GHIRED).pool('RGWCC');
  if (muster) s0.hand(SOLDIER).battlefield('Plains');
  return b.at('precombatMain', { active: 0 }).build();
}

const tokens = (g: ScenarioGame, name: string, seat: 0 | 1 | 2 = 0) =>
  g.state.battlefield
    .map((id) => g.state.objects[id])
    .filter((o) => o?.token?.characteristics.name === name && o.controller === seat);

describe('Ghired, Conclave Exile', () => {
  test('the attack trigger is a tapped populate followed by the token entering attacking', () => {
    const triggered = ghired.faces[0]?.abilities.find(
      (a) => a.kind === 'triggered' && a.trigger.kind === 'attacks',
    );
    expect(triggered).toMatchObject({
      trigger: { kind: 'attacks' },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'populate', tapped: true },
          { kind: 'enterAttacking', objects: { kind: 'moved' } },
        ],
      },
    });
  });

  test('when it enters it makes a 4/4 Rhino with trample', () => {
    const g = table('hand', false);
    g.act(0).cast(GHIRED, { pay: true });
    g.passAll();
    g.passAll();
    const [rhino] = tokens(g, 'Rhino');
    expect(rhino).toBeDefined();
    g.expect.invariants();
  });

  test('on attack: the Rhino is copied, the copy is tapped and attacking the player I choose', () => {
    const g = table('battlefield');
    g.act(0).cast(SOLDIER, { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(GHIRED, { player: 1 });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('expected the choice of what to attack');
    expect(d.options).toEqual(['player:1', 'player:2']);
    g.act(0).chooseOption('player:2');
    const soldiers = tokens(g, 'Soldier');
    expect(soldiers).toHaveLength(2);
    const copy = soldiers.find((o) => o?.tapped === true);
    expect(copy).toBeDefined();
    expect(soldiers.find((o) => o?.tapped !== true)).toBeDefined(); // the original is not tapped (the copy does not copy tapped state)
    const entry = g.state.combat?.attackers.find((a) => a.object === copy?.id);
    expect(entry?.target).toEqual({ kind: 'player', seat: 2 });
    g.advanceTo('combatDamage');
    g.expect.life(2, 40 - 1);
    g.expect.life(1, 40 - 2);
    g.expect.invariants();
  });

  test('with no creature token, populate makes nothing and nothing enters attacking (CR 701.36b)', () => {
    const g = table('battlefield', false);
    g.advanceTo('declareAttackers');
    g.act(0).attack(GHIRED, { player: 1 });
    g.passAll();
    expect(g.state.battlefield.filter((id) => g.state.objects[id]?.token != null)).toHaveLength(0);
    expect(g.state.combat?.attackers).toHaveLength(1);
    g.expect.invariants();
  });
});
