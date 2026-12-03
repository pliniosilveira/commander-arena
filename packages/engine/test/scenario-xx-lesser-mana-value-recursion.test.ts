// "Whenever this creature dies or another artifact you control is put into a graveyard from the battlefield, return to your hand target artifact card in your graveyard with lesser
// mana value." (the abilities of a creature that returns cheaper artifacts when artifacts die; written as the AST the parser lowers it to: two triggered abilities of one body).
// Pins: CR 700.4 (dies = put into a graveyard from the battlefield), CR 603.2c (one trigger for each event), CR 603.10a and 608.2h (the mana value of the object that died is read as it
// last existed on the battlefield, also for a token that has ceased to exist), CR 202.3 and 202.3e ({X} in a mana cost is 0 on the battlefield and in a graveyard; a token with no
// mana cost has mana value 0), CR 115.1 and 603.3d (the target is chosen as the ability is put on the stack, and "lesser" is strictly less), CR 603.3 (no legal target: the ability is not put on the
// stack) and CR 608.2b (a target that is illegal on resolution: nothing happens). Cards: SYNTHETIC Trawler (the ability under test) and SYNTHETIC artifacts, and the real
// Mountain and Treasure.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/index';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const TARGET = {
  id: 't1',
  what: {
    kind: 'object',
    filter: {
      zone: 'graveyard',
      types: ['artifact'],
      controller: 'you',
      manaValueBelow: { kind: 'manaValueOf', of: { kind: 'triggerSubject' } },
    },
  },
} as const;

const RETURN = { kind: 'moveToZone', objects: { kind: 'target', id: 't1' }, to: 'hand' } as const;

const ownDeath = {
  kind: 'triggered',
  trigger: { kind: 'dies', what: { kind: 'this' } },
  targets: [TARGET],
  effect: RETURN,
} as unknown as Ability;

const otherArtifactDeath = {
  kind: 'triggered',
  trigger: { kind: 'dies', what: { types: ['artifact'], other: true, controller: 'you' } },
  targets: [TARGET],
  effect: RETURN,
} as unknown as Ability;

const TRAWLER = singleFaceCard({
  name: 'SYNTHETIC Trawler',
  manaCost: ['3'],
  types: ['artifact', 'creature'],
  subtypes: ['Construct'],
  colors: [],
  colorIdentity: [],
  power: 3,
  toughness: 2,
  oracleText:
    'Whenever this creature dies or another artifact you control is put into a graveyard from the battlefield, return to your hand target artifact card in your graveyard with lesser mana value.',
  abilities: [ownDeath, otherArtifactDeath],
});

const artifact = (name: string, manaCost: readonly string[]) =>
  singleFaceCard({
    name,
    manaCost,
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Test.',
    abilities: [],
  });

const ONE = artifact('SYNTHETIC One', ['1']);
const TWO = artifact('SYNTHETIC Two', ['2']);
const THREE = artifact('SYNTHETIC Three', ['3']);
const FIVE = artifact('SYNTHETIC Five', ['5']);
// {X}{2}: 2 on the battlefield and in a graveyard (CR 202.3e).
const SCALING = artifact('SYNTHETIC Scaling', ['X', '2']);
// A creature card that is not an artifact: never a legal target.
const GOLEM = singleFaceCard({
  name: 'SYNTHETIC Plain Bear',
  manaCost: ['1'],
  types: ['creature'],
  colors: [],
  colorIdentity: [],
  power: 1,
  toughness: 1,
  oracleText: '',
  abilities: [],
});

const destroy = (name: string, objects: unknown, targets: unknown[] = []) =>
  singleFaceCard({
    name,
    manaCost: ['R'],
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'Destroy.',
    spell: { targets, effect: { kind: 'destroy', objects } },
  } as unknown as Parameters<typeof singleFaceCard>[0]);

const SMASH = destroy('SYNTHETIC Smash', { kind: 'target', id: 't1' }, [
  { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['artifact'] } } },
]);
const SWEEP = destroy('SYNTHETIC Sweep', {
  kind: 'each',
  filter: { zone: 'battlefield', types: ['artifact'] },
});

const EDICT = singleFaceCard({
  name: 'SYNTHETIC Edict',
  manaCost: ['R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'Sacrifice an artifact.',
  spell: {
    effect: {
      kind: 'sacrifice',
      objects: { kind: 'choose', filter: { types: ['artifact'], controller: 'you' } },
    },
  },
} as unknown as Parameters<typeof singleFaceCard>[0]);

// A token that is a copy of the artifact it targets: it keeps that artifact's mana cost (CR 707.2), so it dies with that mana value.
const COPIER = singleFaceCard({
  name: 'SYNTHETIC Copier',
  manaCost: ['R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'Create a token that is a copy of target artifact.',
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['artifact'] } } },
    ],
    effect: {
      kind: 'createToken',
      token: { kind: 'copyOf', object: { kind: 'target', id: 't1' } },
      count: 1,
    },
  },
} as unknown as Parameters<typeof singleFaceCard>[0]);

const TREASURE_MAKER = singleFaceCard({
  name: 'SYNTHETIC Treasure Maker',
  manaCost: ['R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'Create a Treasure token.',
  spell: {
    effect: { kind: 'createToken', token: { kind: 'preset', preset: 'Treasure' }, count: 1 },
  },
} as unknown as Parameters<typeof singleFaceCard>[0]);

const DEFS = [
  TRAWLER,
  ONE,
  TWO,
  THREE,
  FIVE,
  SCALING,
  GOLEM,
  SMASH,
  SWEEP,
  EDICT,
  COPIER,
  TREASURE_MAKER,
];

/** Seat 0: Trawler and three Mountains on the battlefield, the given graveyard cards; seat 1 has nothing unless the caller adds it. */
const base = (graveyard: readonly string[], extra: readonly string[] = []) => {
  let b = scenario();
  for (const d of DEFS) b = b.define(d);
  return b
    .seat(0)
    .battlefield(TRAWLER.name, 'Mountain', 'Mountain', 'Mountain', ...extra)
    .graveyard(...graveyard);
};

type Game = ReturnType<ReturnType<typeof base>['build']>;

/** Answers every question until the stack is empty: triggers in the order listed, each target the named card when it is legal (else the first legal one), each sacrifice the first one listed. */
function settle(g: Game, prefer: readonly string[] = []): void {
  for (let i = 0; i < 40; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') {
      g.act(d.seat).orderTriggers(...d.triggers.map((_, n) => n));
    } else if (d?.kind === 'targets') {
      const legal = d.specs[0]?.legal ?? [];
      const wanted = prefer.flatMap((name) => g.find({ name, zone: 'graveyard', seat: d.seat }));
      const named = legal.find((t) => t.kind === 'object' && wanted.some((o) => o.id === t.id));
      const pick = named ?? legal[0];
      if (pick === undefined) throw new Error('no legal target');
      g.act(d.seat).choose({ kind: 'chooseTargets', targets: [pick] });
    } else if (g.state.stack.length === 0 && d?.kind === 'priority') {
      return;
    } else {
      g.pass();
    }
  }
  throw new Error('the stack did not settle');
}

const inGraveyard = (g: Game, name: string) => g.find({ name, zone: 'graveyard', seat: 0 }).length;
const inHand = (g: Game, name: string) => g.find({ name, zone: 'hand', seat: 0 }).length;

describe('the card is valid', () => {
  test('both abilities pass validation, which reads a trigger about a permanent for a mana value', () => {
    expect(validateCard(TRAWLER)).toEqual([]);
  });

  test('a trigger with no subject has no mana value to read in a target filter', () => {
    const face = TRAWLER.faces[0];
    if (face === undefined) throw new Error('no face');
    const upkeep = { ...ownDeath, trigger: { kind: 'step', step: 'upkeep', whose: 'you' } };
    expect(
      validateCard({ ...TRAWLER, faces: [{ ...face, abilities: [upkeep] }] } as never).length,
    ).toBeGreaterThan(0);
  });
});

describe('the creature itself dies (mana value 3)', () => {
  test('returns an artifact card with lesser mana value; one with equal or greater is not a legal target', () => {
    const g = base([ONE.name, THREE.name, FIVE.name, GOLEM.name]).hand(SMASH.name).build();
    g.act(0).cast(SMASH.name, { targets: [TRAWLER.name], pay: true });
    g.passAll();
    // Only the mana value 1 artifact card qualifies: the 3 (equal), the 5 and the non-artifact creature card do not.
    expect(inHand(g, ONE.name)).toBe(1);
    expect(inGraveyard(g, ONE.name)).toBe(0);
    expect(inGraveyard(g, THREE.name)).toBe(1);
    expect(inGraveyard(g, FIVE.name)).toBe(1);
    expect(inGraveyard(g, GOLEM.name)).toBe(1);
    g.expect.invariants();
  });

  test('with several legal cards the controller chooses the target', () => {
    const g = base([ONE.name, TWO.name, THREE.name]).hand(SMASH.name).build();
    g.act(0).cast(SMASH.name, { targets: [TRAWLER.name], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ name: TWO.name, zone: 'graveyard', seat: 0 });
    g.passAll();
    expect(inHand(g, TWO.name)).toBe(1);
    expect(inGraveyard(g, ONE.name)).toBe(1);
    expect(inGraveyard(g, THREE.name)).toBe(1);
  });

  test('no artifact card with lesser mana value: the ability does nothing', () => {
    const g = base([THREE.name, FIVE.name]).hand(SMASH.name).build();
    g.act(0).cast(SMASH.name, { targets: [TRAWLER.name], pay: true });
    g.passAll();
    g.expect.stack([]);
    expect(inHand(g, THREE.name)).toBe(0);
    expect(inHand(g, FIVE.name)).toBe(0);
    g.expect.invariants();
  });

  test("an opponent's graveyard is not yours: its artifact cards are no target", () => {
    const g = base([]).hand(SMASH.name).seat(1).graveyard(ONE.name).build();
    g.act(0).cast(SMASH.name, { targets: [TRAWLER.name], pay: true });
    g.passAll();
    expect(g.find({ name: ONE.name, zone: 'graveyard', seat: 1 })).toHaveLength(1);
    expect(inHand(g, ONE.name)).toBe(0);
  });
});

describe('another artifact you control is put into a graveyard from the battlefield', () => {
  test('its mana value is the limit: a mana value 3 artifact dies, so mana value 2 returns and 3 does not', () => {
    const g = base([TWO.name, THREE.name, FIVE.name], [THREE.name]).hand(SMASH.name).build();
    g.act(0).cast(SMASH.name, {
      targets: [{ name: THREE.name, zone: 'battlefield', seat: 0 }],
      pay: true,
    });
    g.passAll();
    // The two Three cards: the one that died is in the graveyard too (mana value 3, not less than 3).
    expect(inHand(g, TWO.name)).toBe(1);
    expect(inGraveyard(g, THREE.name)).toBe(2);
    expect(inGraveyard(g, FIVE.name)).toBe(1);
    g.expect.zone(TRAWLER.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a sacrificed artifact counts as well as a destroyed one', () => {
    const g = base([ONE.name, TWO.name, THREE.name], [FIVE.name]).hand(EDICT.name).build();
    g.act(0).cast(EDICT.name, { pay: true });
    g.passAll();
    // The controller sacrifices the Five (the Trawler is an artifact too and could have been chosen).
    g.act(0).choosePermanents({ name: FIVE.name, zone: 'battlefield', seat: 0 });
    g.passAll();
    settle(g, [THREE.name]);
    // Mana value 5: the Three is below it.
    expect(inHand(g, THREE.name)).toBe(1);
    g.expect.zone(TRAWLER.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('{X} in the mana cost is 0 on the battlefield: {X}{2} is mana value 2, so only a card below 2 returns', () => {
    const g = base([ONE.name, TWO.name], [SCALING.name]).hand(SMASH.name).build();
    g.act(0).cast(SMASH.name, { targets: [{ name: SCALING.name, seat: 0 }], pay: true });
    g.passAll();
    expect(inHand(g, ONE.name)).toBe(1);
    expect(inGraveyard(g, TWO.name)).toBe(1);
  });

  test("an opponent's artifact dying does not trigger it", () => {
    const g = base([ONE.name]).hand(SMASH.name).seat(1).battlefield(THREE.name).build();
    g.act(0).cast(SMASH.name, { targets: [{ name: THREE.name, seat: 1 }], pay: true });
    g.passAll();
    g.expect.stack([]);
    expect(inHand(g, ONE.name)).toBe(0);
    expect(inGraveyard(g, ONE.name)).toBe(1);
  });
});

describe('a token that dies', () => {
  test('a Treasure token has mana value 0: no artifact card is below it, so the ability does nothing (CR 202.3)', () => {
    const g = base([ONE.name]).hand(TREASURE_MAKER.name, EDICT.name).build();
    g.act(0).cast(TREASURE_MAKER.name, { pay: true });
    g.passAll();
    g.act(0).cast(EDICT.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: 'Treasure', zone: 'battlefield', seat: 0 });
    g.passAll();
    g.expect.stack([]);
    expect(g.find({ name: 'Treasure' })).toHaveLength(0);
    expect(inHand(g, ONE.name)).toBe(0);
    expect(inGraveyard(g, ONE.name)).toBe(1);
    g.expect.invariants();
  });

  test('a token copy of a mana value 5 artifact dies: its last-known mana value 5 is the limit although it ceased to exist (CR 603.10a, 608.2h)', () => {
    const g = base([FIVE.name, THREE.name], [FIVE.name]).hand(COPIER.name, EDICT.name).build();
    g.act(0).cast(COPIER.name, {
      targets: [{ name: FIVE.name, zone: 'battlefield', seat: 0 }],
      pay: true,
    });
    g.passAll();
    const fives = g.find({ name: FIVE.name, zone: 'battlefield', seat: 0 });
    expect(fives).toHaveLength(2);
    // The card was on the battlefield first, the token came after it.
    expect(fives.map((o) => o.card === null)).toEqual([false, true]);
    g.act(0).cast(EDICT.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: FIVE.name, zone: 'battlefield', seat: 0, nth: 1 });
    g.passAll();
    settle(g, [THREE.name]);
    const left = g.find({ name: FIVE.name, zone: 'battlefield', seat: 0 });
    expect(left.map((o) => o.card === null)).toEqual([false]);
    // The token died with mana value 5: the Three returns; the Five card in the graveyard is not below 5.
    expect(inHand(g, THREE.name)).toBe(1);
    expect(inHand(g, FIVE.name)).toBe(0);
    expect(inGraveyard(g, FIVE.name)).toBe(1);
    g.expect.invariants();
  });
});

describe('two artifacts dying together trigger once each (CR 603.2c)', () => {
  test('the creature (mana value 3) and a mana value 2 artifact die together: two abilities, each with its own limit', () => {
    const g = base([ONE.name, TWO.name], [TWO.name]).hand(SWEEP.name).build();
    g.act(0).cast(SWEEP.name, { pay: true });
    g.passAll();
    // The creature's own death may take the Two card (2 < 3); the other artifact's death (2) can only take the One.
    settle(g, [TWO.name]);
    expect(inHand(g, ONE.name)).toBe(1);
    expect(inHand(g, TWO.name)).toBe(1);
    g.expect.invariants();
  });
});

describe('with more seats', () => {
  const four = (graveyard0: readonly string[], graveyard1: readonly string[]) => {
    let b = scenario({ seats: 4 });
    for (const d of DEFS) b = b.define(d);
    return b
      .seat(0)
      .battlefield(TRAWLER.name, 'Mountain')
      .graveyard(...graveyard0)
      .hand(SMASH.name)
      .seat(1)
      .graveyard(...graveyard1)
      .seat(2)
      .battlefield(THREE.name);
  };

  test('an artifact of another player dying does not trigger it', () => {
    const g = four([ONE.name], []).build();
    g.act(0).cast(SMASH.name, { targets: [{ name: THREE.name, seat: 2 }], pay: true });
    g.passAll();
    g.expect.stack([]);
    expect(inHand(g, ONE.name)).toBe(0);
    g.expect.zone(THREE.name, 'graveyard', { seat: 2 });
  });

  test('the creature dying returns a card of your graveyard, never of another player', () => {
    const g = four([TWO.name], [ONE.name]).build();
    g.act(0).cast(SMASH.name, { targets: [TRAWLER.name], pay: true });
    g.passAll();
    expect(inHand(g, TWO.name)).toBe(1);
    expect(g.find({ name: ONE.name, zone: 'graveyard', seat: 1 })).toHaveLength(1);
    g.expect.invariants();
  });
});
