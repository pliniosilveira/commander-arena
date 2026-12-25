// "You may have ~ assign its combat damage as though it weren't blocked." (Tornado Elemental) and "As long as ~ is attacking, for each creature you control, you may have that
// creature assign its combat damage as though it weren't blocked." (Siege Behemoth): the permission of a permanent for itself, and of a group while the permanent attacks.
// Pins: CR 510.1b and 510.1c (the whole of the damage goes to what the creature attacks, or to the blockers), CR 506.4 and 611.3a (the permission is there only while the source is
// attacking), and that nothing else of the combat or the source may be read by a static condition (CR 613.8). Three seats: the defender is not the next one. Cards: SYNTHETIC.
import { describe, expect, test } from 'vitest';
import type { Ability, Condition } from '../src/ast/types';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SELF = 'SYNTHETIC Self Unblocked 4/4';
const HERD = 'SYNTHETIC Herd Leader 4/4'; // while attacking, the permission for each creature its controller controls
const FATTY = 'SYNTHETIC Plain 4/4';
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 12 }, () => 'Plains');

const attacking: Condition = { kind: 'thisMatches', filter: { attacking: true } };

const creature = (name: string, abilities: readonly Ability[] = []) =>
  singleFaceCard({
    name,
    manaCost: ['1'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power: 4,
    toughness: 4,
    oracleText: '',
    abilities,
  });

const self = creature(SELF, [
  {
    kind: 'static',
    static: {
      kind: 'restriction',
      subject: { kind: 'this' },
      restriction: 'mayAssignDamageAsUnblocked',
    },
  },
]);
const herdAbility: Ability = {
  kind: 'static',
  static: {
    kind: 'restriction',
    subject: { kind: 'filter', filter: { types: ['creature'], controller: 'you' } },
    restriction: 'mayAssignDamageAsUnblocked',
  },
  condition: attacking,
};
const herd = creature(HERD, [herdAbility]);

function combat(attackers: readonly string[], blocked: string, board: readonly string[]) {
  let b = scenario({ seats: 3 });
  for (const c of [self, herd, creature(FATTY)]) b = b.define(c);
  b.seat(0)
    .battlefield(...board)
    .library(...FILLER);
  b.seat(1).library(...FILLER);
  b.seat(2)
    .battlefield(BEARS)
    .library(...FILLER);
  const g = b.at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers');
  g.act(0).attack([...attackers], { player: 2 });
  g.advanceTo('declareBlockers');
  g.act(2).declareBlockers([{ blocker: BEARS, attacker: blocked }]);
  g.passAll();
  return g;
}

describe('the permission of a permanent for itself', () => {
  test('the card is valid', () => {
    expect(validateCard(self)).toEqual([]);
  });

  test('a blocked creature may assign all of its damage to the player it attacks', () => {
    const g = combat([SELF], SELF, [SELF]);
    g.expect.pending('assignDamage', 0);
    g.act(0).assignDamage([{ from: SELF, to: { player: 2 }, amount: 4 }]);
    g.expect.life(2, 36);
    g.expect.life(1, 40);
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
  });

  test('another creature of its controller has no such permission', () => {
    const g = combat([FATTY], FATTY, [SELF, FATTY]);
    g.expect.life(2, 40);
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
  });
});

describe('the permission of a group while the source attacks (CR 506.4, 611.3a)', () => {
  test('the card is valid', () => {
    expect(validateCard(herd)).toEqual([]);
  });

  test('each other creature of the controller may, when the source attacks too', () => {
    const g = combat([HERD, FATTY], FATTY, [HERD, FATTY]);
    g.expect.pending('assignDamage', 0);
    g.act(0).assignDamage([{ from: FATTY, to: { player: 2 }, amount: 4 }]);
    // The Herd Leader, unblocked, deals its 4 too.
    g.expect.life(2, 32);
  });

  test('the source itself may', () => {
    const g = combat([HERD], HERD, [HERD]);
    g.expect.pending('assignDamage', 0);
    g.act(0).assignDamage([{ from: HERD, to: { player: 2 }, amount: 4 }]);
    g.expect.life(2, 36);
  });

  test('not while the source stays home', () => {
    const g = combat([FATTY], FATTY, [HERD, FATTY]);
    g.expect.life(2, 40);
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
  });

  test('a static condition may read no other test of the combat or the source (CR 613.8)', () => {
    const bad = creature('SYNTHETIC Bad Herd', [
      {
        ...herdAbility,
        condition: {
          kind: 'thisMatches',
          filter: { attacking: true, power: { cmp: 'atLeast', value: 1 } },
        },
      },
    ]);
    expect(validateCard(bad).length).toBeGreaterThan(0);
    const pumped = creature('SYNTHETIC Bad Pump', [
      {
        kind: 'static',
        static: { kind: 'modifyPt', subject: { kind: 'this' }, power: 1, toughness: 1 },
        condition: attacking,
      },
    ]);
    expect(validateCard(pumped).length).toBeGreaterThan(0);
  });
});
