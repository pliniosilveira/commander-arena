// "Whenever a spell or ability an opponent controls destroys a noncreature permanent you control, you may destroy target permanent that opponent controls." (the trigger
// `destroyedByEffect`). Pins: CR 701.8a (to destroy), 701.8b (lethal damage is no spell or ability), 603.10a (the ability looks back, so it sees itself destroyed), 603.2c (once
// for each permanent), 603.3d (the target is chosen as the ability goes on the stack), 102.3 (every other player is an opponent). Every card is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { type CardDefinition, type Effect, type TargetSpec, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const LIBRARY = Array.from({ length: 8 }, () => 'Plains');
const JUSTICE = 'SYNTHETIC Justice';

const justice = singleFaceCard({
  name: JUSTICE,
  manaCost: ['2', 'W'],
  types: ['enchantment'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText:
    'Whenever a spell or ability an opponent controls destroys a noncreature permanent you control, you may destroy target permanent that opponent controls.',
  abilities: [
    {
      kind: 'triggered',
      trigger: {
        kind: 'destroyedByEffect',
        what: { notTypes: ['creature'], controller: 'you' },
        by: 'opponent',
      },
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', controller: 'triggerPlayer' },
          },
        },
      ],
      optional: true,
      effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
    },
  ],
});

function spell(name: string, effect: Effect, targets: readonly TargetSpec[] = []): CardDefinition {
  return singleFaceCard({
    name,
    manaCost: ['0'],
    types: ['instant'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    spell: { targets, effect },
  });
}
const PERMANENT: readonly TargetSpec[] = [
  { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield' } } },
];
const SMASH = spell(
  'SYNTHETIC Smash',
  { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
  PERMANENT,
);
const BANISH = spell(
  'SYNTHETIC Banish',
  { kind: 'exile', objects: { kind: 'target', id: 't1' } },
  PERMANENT,
);
const RAZE = spell('SYNTHETIC Raze', {
  kind: 'destroy',
  objects: { kind: 'each', filter: { notTypes: ['creature', 'land'] } },
});
const EDICT = spell('SYNTHETIC Edict', {
  kind: 'sacrifice',
  objects: { kind: 'choose', filter: { types: ['artifact'] } },
  player: { kind: 'eachOpponent' },
});

/** Three seats; seat 0 has Justice, a Sol Ring and a Bears; seats 1 and 2 have the removal, a Sol Ring and a Bears each. */
const table = (priority: 0 | 1 | 2 = 1): ScenarioGame => {
  const b = scenario({ seats: 3 })
    .define(justice)
    .define(SMASH)
    .define(BANISH)
    .define(RAZE)
    .define(EDICT)
    .seat(0)
    .library(...LIBRARY)
    .hand(SMASH.name)
    .battlefield(JUSTICE, 'Sol Ring', 'Grizzly Bears')
    .seat(1)
    .library(...LIBRARY)
    .hand(SMASH.name, BANISH.name, RAZE.name, EDICT.name)
    .battlefield('Sol Ring', 'Grizzly Bears')
    .seat(2)
    .library(...LIBRARY)
    .hand(SMASH.name)
    .battlefield('Sol Ring', 'Grizzly Bears');
  return b.at('precombatMain', { active: 0, turn: 3, priority }).build();
};

const at = (name: string, seat: 0 | 1 | 2) => ({ name, zone: 'battlefield' as const, seat });

/** `seat` casts Smash at `target` of `controller` and only the spell resolves. */
function smash(g: ScenarioGame, seat: 0 | 1 | 2, target: string, controller: 0 | 1 | 2): void {
  g.act(seat).cast(SMASH.name, { targets: [at(target, controller)], pay: true });
  g.passAll();
}

/** No trigger: everything resolved and nothing is being asked. */
function quiet(g: ScenarioGame): void {
  expect(g.state.stack).toHaveLength(0);
  expect(g.state.pending?.kind).toBe('priority');
}

describe('a spell or ability an opponent controls destroys a noncreature permanent you control', () => {
  test('it is a runnable card', () => {
    expect(validateCard(justice)).toEqual([]);
  });

  test("an opponent destroys your artifact: you may destroy that opponent's permanent", () => {
    const g = table();
    smash(g, 1, 'Sol Ring', 0);
    g.expect.zone('Sol Ring', 'graveyard', { seat: 0 });
    // Only that opponent's permanents can be targeted (not the third player's, nor your own).
    expect(() => g.act(0).chooseTargets(at('Sol Ring', 2))).toThrow();
    expect(() => g.act(0).chooseTargets(at(JUSTICE, 0))).toThrow();
    g.act(0).chooseTargets(at('Sol Ring', 1));
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Sol Ring', 'graveyard', { seat: 1 });
    expect(g.find(at('Sol Ring', 2))).toHaveLength(1);
    g.expect.invariants();
  });

  test('the third player destroys it: their permanent is the one (CR 102.3)', () => {
    const g = table(2);
    smash(g, 2, 'Sol Ring', 0);
    g.act(0).chooseTargets(at('Grizzly Bears', 2));
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 2 });
    expect(g.find(at('Grizzly Bears', 1))).toHaveLength(1);
  });

  test('you may decline', () => {
    const g = table();
    smash(g, 1, 'Sol Ring', 0);
    g.act(0).chooseTargets(at('Sol Ring', 1));
    g.passAll();
    g.act(0).decline();
    g.passAll();
    expect(g.find(at('Sol Ring', 1))).toHaveLength(1);
  });

  test('it triggers when it is itself destroyed (ruling, CR 603.10a)', () => {
    const g = table();
    smash(g, 1, JUSTICE, 0);
    g.expect.zone(JUSTICE, 'graveyard', { seat: 0 });
    g.act(0).chooseTargets(at('Sol Ring', 1));
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Sol Ring', 'graveyard', { seat: 1 });
  });

  test('your own spell destroys it: no trigger', () => {
    const g = table(0);
    smash(g, 0, 'Sol Ring', 0);
    quiet(g);
  });

  test('a creature, an exile and a sacrifice do not count (ruling)', () => {
    const creature = table();
    smash(creature, 1, 'Grizzly Bears', 0);
    quiet(creature);
    const exile = table();
    exile.act(1).cast(BANISH.name, { targets: [at('Sol Ring', 0)], pay: true });
    exile.passAll();
    quiet(exile);
    const edict = table();
    edict.act(1).cast(EDICT.name, { pay: true });
    edict.passAll();
    edict.expect.zone('Sol Ring', 'graveyard', { seat: 0 });
    quiet(edict);
  });

  test("another player's noncreature permanent is not yours", () => {
    const g = table();
    smash(g, 1, 'Sol Ring', 2);
    quiet(g);
  });

  test('a board wipe triggers once for each of your noncreature permanents (CR 603.2c)', () => {
    const g = table();
    g.act(1).cast(RAZE.name, { pay: true });
    g.passAll();
    // Sol Ring and Justice were destroyed: two triggers (seat 1 has one permanent left, so the target is chosen for them).
    g.act(0).decline();
    g.passAll();
    g.act(0).decline();
    g.passAll();
    quiet(g);
  });

  test('an indestructible permanent is not destroyed: no trigger (CR 702.12b)', () => {
    const vault = singleFaceCard({
      name: 'SYNTHETIC Vault',
      manaCost: ['1'],
      types: ['artifact'],
      colors: [],
      colorIdentity: [],
      oracleText: 'Indestructible',
      abilities: [{ kind: 'keyword', keyword: { kind: 'indestructible' } }],
    });
    const g = scenario({ seats: 3 })
      .define(justice)
      .define(SMASH)
      .define(vault)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(JUSTICE, vault.name)
      .seat(1)
      .library(...LIBRARY)
      .hand(SMASH.name)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3, priority: 1 })
      .build();
    smash(g, 1, vault.name, 0);
    quiet(g);
  });
});
