// "Whenever ~ attacks, populate. The token enters tapped and attacking." (Ghired, Conclave Exile): `populate` with `tapped` and an `enterAttacking` of `moved` after it.
// Pins: CR 701.36a (populate), CR 110.5b (a token that enters tapped), CR 508.4 (a creature put onto the battlefield attacking is never declared, so no attack trigger sees it; its
// controller chooses what it attacks, and effects that stop a creature from attacking do not stop it), 3 seats (the choice is among every opponent). Cards: the SYNTHETIC cards of this
// file and of synthetic-populate.ts.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const HERALD = 'SYNTHETIC Marching Herald';
const WATCHER = 'SYNTHETIC Attack Watcher';
const RITE = 'SYNTHETIC Rite of Tapping';
const WALL = 'SYNTHETIC Wall Muster';
const SOLDIER = 'SYNTHETIC Soldier Muster';
const BEARS = 'Grizzly Bears';

const herald = singleFaceCard({
  name: HERALD,
  manaCost: ['2', 'G'],
  types: ['creature'],
  subtypes: ['Elf'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 2,
  toughness: 2,
  oracleText: 'SYNTHETIC: Whenever this attacks, populate. The token enters tapped and attacking.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'populate', tapped: true },
          { kind: 'enterAttacking', objects: { kind: 'moved' } },
        ],
      },
    },
  ],
});

// "Whenever a creature you control attacks, you gain 1 life."
const watcher = singleFaceCard({
  name: WATCHER,
  manaCost: ['1'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC: Whenever a creature you control attacks, you gain 1 life.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { types: ['creature'], controller: 'you' } },
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
    },
  ],
});

// "Populate. The token enters tapped."
const rite = singleFaceCard({
  name: RITE,
  manaCost: ['W'],
  types: ['sorcery'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC: Populate. The token enters tapped.',
  spell: { effect: { kind: 'populate', tapped: true } },
});

// "Create a 0/3 colorless Wall creature token with defender."
const wall = singleFaceCard({
  name: WALL,
  manaCost: ['W'],
  types: ['sorcery'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC: Create a 0/3 white Wall creature token with defender.',
  spell: {
    effect: {
      kind: 'createToken',
      token: {
        kind: 'custom',
        definition: {
          name: 'Wall',
          manaCost: null,
          supertypes: [],
          types: ['creature'],
          subtypes: ['Wall'],
          colors: ['W'],
          power: 0,
          toughness: 3,
          loyalty: null,
          defense: null,
          oracleText: '',
          abilities: [{ kind: 'keyword', keyword: { kind: 'defender' } }],
        },
      },
      count: 1,
    },
  },
});

const tokensOf = (g: ReturnType<typeof board>, name: string, seat: 0 | 1 | 2 = 0) =>
  g.state.battlefield
    .map((id) => g.state.objects[id])
    .filter((o) => o?.token?.characteristics.name === name && o.controller === seat);

function board(spells: readonly string[], seats: 2 | 3 = 3, extra: readonly string[] = []) {
  let b = scenario({ seats })
    .define(herald)
    .define(watcher)
    .define(rite)
    .define(wall)
    .seat(0)
    .battlefield(HERALD, ...extra)
    .battlefield('Plains', { count: 4 })
    .hand(...spells);
  b = b.seat(1).battlefield(BEARS);
  if (seats === 3) b = b.seat(2).battlefield(BEARS);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('the cards are valid', () => {
  test.each([herald, watcher, rite, wall])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('populate with tapped (CR 701.36a, 110.5b)', () => {
  test('tapped is true or left out', () => {
    const bad = singleFaceCard({
      name: 'SYNTHETIC Bad Rite',
      manaCost: ['W'],
      types: ['sorcery'],
      colors: ['W'],
      colorIdentity: ['W'],
      oracleText: 'SYNTHETIC',
      spell: { effect: { kind: 'populate', tapped: false as never } },
    });
    expect(validateCard(bad).map((i) => i.path)).toContain('faces[0].spell.effect.tapped');
  });

  test('the new token enters tapped; the token it copies stays as it was', () => {
    const g = board([SOLDIER, RITE], 2);
    g.act(0).cast(SOLDIER, { pay: true });
    g.passAll();
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    const soldiers = tokensOf(g, 'Soldier');
    expect(soldiers).toHaveLength(2);
    expect(soldiers.filter((o) => o?.tapped === true)).toHaveLength(1);
    expect(soldiers.filter((o) => o?.tapped !== true)).toHaveLength(1);
    g.expect.invariants();
  });
});

describe('"populate. The token enters tapped and attacking" (CR 508.4)', () => {
  const attack = (g: ReturnType<typeof board>) => {
    g.advanceTo('declareAttackers');
    g.act(0).attack(HERALD, { player: 1 });
    g.passAll();
  };

  test('at 3 seats the controller chooses whom the token attacks; the choice is asked', () => {
    const g = board([SOLDIER]);
    g.act(0).cast(SOLDIER, { pay: true });
    g.passAll();
    attack(g);
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error('expected the choice of what to attack');
    expect(d).toMatchObject({ seat: 0, purpose: 'attackTarget' });
    expect(d.options).toEqual(['player:1', 'player:2']);
    g.act(0).chooseOption('player:2');
    const ids = tokensOf(g, 'Soldier').map((o) => o?.id);
    expect(ids).toHaveLength(2);
    const copy = tokensOf(g, 'Soldier').find((o) => o?.tapped === true);
    expect(copy).toBeDefined();
    expect(g.state.combat?.attackers.find((a) => a.object === copy?.id)?.target).toEqual({
      kind: 'player',
      seat: 2,
    });
    g.expect.combat({
      targets: [{ attacker: HERALD, target: { player: 1 } }],
    });
    g.expect.invariants();
  });

  test('the token is tapped, attacks, and deals damage to the chosen player', () => {
    const g = board([SOLDIER]);
    g.act(0).cast(SOLDIER, { pay: true });
    g.passAll();
    attack(g);
    g.act(0).chooseOption('player:2');
    g.advanceTo('combatDamage');
    g.expect.life(2, 40 - 1);
    g.expect.life(1, 40 - 2);
  });

  test('with no creature token nothing enters (CR 701.36b)', () => {
    const g = board([]);
    attack(g);
    expect(g.state.battlefield.filter((id) => g.state.objects[id]?.token != null)).toHaveLength(0);
    g.expect.invariants();
  });

  test('it was never declared as an attacker: "whenever a creature attacks" does not trigger for it (CR 508.4)', () => {
    const g = board([SOLDIER], 3, [WATCHER]);
    g.act(0).cast(SOLDIER, { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(HERALD, { player: 1 });
    g.act(0).orderTriggers(HERALD, WATCHER);
    g.passAll();
    g.act(0).chooseOption('player:1');
    expect(g.state.combat?.attackers).toHaveLength(2);
    g.expect.life(0, 41); // only the Herald's attack triggered the Watcher
    g.expect.invariants();
  });

  test('an effect that stops a creature from attacking does not stop it (defender, CR 508.4)', () => {
    const g = board([WALL]);
    g.act(0).cast(WALL, { pay: true });
    g.passAll();
    attack(g);
    g.act(0).chooseOption('player:1');
    const walls = tokensOf(g, 'Wall');
    expect(walls).toHaveLength(2);
    const copy = walls.find((o) => o?.tapped === true);
    expect(g.state.combat?.attackers.some((a) => a.object === copy?.id)).toBe(true);
  });
});
