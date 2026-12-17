// Two turn-history reads (swell deck, group C):
// - "for each nontoken creature put into your graveyard from the battlefield this turn" (Caller of the Claw): the amount `diedThisTurn` with `intoYourGraveyard`, which counts the
//   permanents the controller of the effect OWNED that died this turn, whoever controlled them (CR 400.3: a card goes to its owner's graveyard; CR 108.3; CR 111.7: a token is no card).
// - "If a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled, you may pay {G} rather than pay this spell's mana cost" (Cobra
//   Trap): the alternative cost `payMana` with the condition `destroyedThisTurn` (CR 118.9, 601.2b, 701.8a, 701.8b, 102.3).
// Rulings of Cobra Trap (2009-10-01, Scryfall): only an effect with the word "destroy" counts, not an exile or a sacrifice an opponent's spell causes; the alternative cost may be ignored.
// Every card here is SYNTHETIC and defined in this file.
import { describe, expect, test } from 'vitest';
import {
  type AlternativeCost,
  type Amount,
  type CardDefinition,
  type Condition,
  type Effect,
  fixtureCard,
  type TargetSpec,
  validateCard,
} from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

/** A {0} instant with this effect, so any seat can cast it without lands. */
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

const bears = fixtureCard('Grizzly Bears').faces[0];
if (bears === undefined) throw new Error('missing Bears');

const MAKE = spell('SYNTHETIC Owned Cubs', {
  kind: 'createToken',
  count: 2,
  token: { kind: 'custom', definition: { ...bears, name: 'SYNTHETIC Owned Cub', manaCost: null } },
});
const WIPE = spell('SYNTHETIC Owned Wipe', {
  kind: 'destroy',
  objects: { kind: 'each', filter: { types: ['creature'] } },
});
const OWNED: Amount = {
  kind: 'diedThisTurn',
  controller: 'any',
  types: ['creature'],
  token: false,
  intoYourGraveyard: true,
};
const COUNT = spell('SYNTHETIC Owned Count', {
  kind: 'gainLife',
  player: { kind: 'you' },
  amount: OWNED,
});

describe('creatures put into your graveyard from the battlefield this turn (CR 400.3, 111.7)', () => {
  const table = (): ScenarioGame =>
    scenario({ seats: 3 })
      .define(MAKE)
      .define(WIPE)
      .define(COUNT)
      .seat(0)
      .library(...LIBRARY)
      .hand(MAKE.name, WIPE.name, COUNT.name)
      .battlefield('Grizzly Bears', 'Llanowar Elves')
      // Owned by seat 0, controlled by seat 1: it goes to seat 0's graveyard.
      .battlefield('Grizzly Bears', { controller: 1 })
      .seat(1)
      .library(...LIBRARY)
      // Owned by seat 1, controlled by seat 0: it goes to seat 1's graveyard.
      .battlefield('Llanowar Elves', { controller: 0 })
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('two of your creatures and one you owned under an opponent count; tokens and the creatures of others do not', () => {
    const g = table();
    g.act(0).cast(MAKE.name, { pay: true });
    g.passAll();
    g.act(0).cast(WIPE.name, { pay: true });
    g.passAll();
    expect(g.find({ name: 'Grizzly Bears', zone: 'battlefield' })).toHaveLength(0);
    expect(g.find({ name: 'Llanowar Elves', zone: 'battlefield' })).toHaveLength(0);
    expect(Object.values(g.state.objects).filter((o) => o.zone === 'battlefield')).toEqual([]);
    g.act(0).cast(COUNT.name, { pay: true });
    g.passAll();
    g.expect.life(0, 43);
    g.expect.invariants();
  });

  test('the death records the owner only when it is not the controller', () => {
    const g = table();
    g.act(0).cast(WIPE.name, { pay: true });
    g.passAll();
    const owners = g.state.turnLog.died.map((e) => e.owner);
    expect(owners.filter((o) => o !== undefined).sort()).toEqual([0, 1]);
    expect(owners.filter((o) => o === undefined)).toHaveLength(3);
  });

  test('nothing died: 0', () => {
    const g = table();
    g.act(0).cast(COUNT.name, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
  });

  test('validateCard refuses the read with a controller or with the permanents that left', () => {
    const bad = (amount: Record<string, unknown>) =>
      validateCard(
        spell('SYNTHETIC Owned Bad', {
          kind: 'gainLife',
          player: { kind: 'you' },
          amount: amount as unknown as Amount,
        }),
      ).map((i) => i.path);
    expect(bad({ ...OWNED })).toEqual([]);
    expect(bad({ ...OWNED, controller: 'you' }).some((p) => p.endsWith('intoYourGraveyard'))).toBe(
      true,
    );
    expect(
      bad({ ...OWNED, leftBattlefield: true }).some((p) => p.endsWith('intoYourGraveyard')),
    ).toBe(true);
  });
});

const TRAP = 'SYNTHETIC Snake Trap';
const destroyedNoncreature: Condition = { kind: 'destroyedThisTurn', notTypes: ['creature'] };
const trapAlt: AlternativeCost = {
  kind: 'payMana',
  cost: [{ kind: 'mana', symbols: ['G'] }],
  condition: destroyedNoncreature,
};
const trap = singleFaceCard({
  name: TRAP,
  manaCost: ['4', 'G', 'G'],
  types: ['instant'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText:
    "If a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled, you may pay {G} rather than pay this spell's mana cost. Each opponent loses 1 life.",
  alternativeCosts: [trapAlt],
  spell: { effect: { kind: 'loseLife', player: { kind: 'eachOpponent' }, amount: 1 } },
});
const permanentTarget: readonly TargetSpec[] = [
  { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield' } } },
];
const SHATTER = spell(
  'SYNTHETIC Smash Permanent',
  { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
  permanentTarget,
);
const BANISH = spell(
  'SYNTHETIC Banish Permanent',
  { kind: 'exile', objects: { kind: 'target', id: 't1' } },
  permanentTarget,
);
const EDICT = spell('SYNTHETIC Artifact Edict', {
  kind: 'sacrifice',
  objects: { kind: 'choose', filter: { types: ['artifact'] } },
  player: { kind: 'eachOpponent' },
});

/** Three seats; seat 0 is active and holds the Trap with one Forest and a Sol Ring; seat 1 has the priority with the removal in hand; every seat has a Grizzly Bears. */
const trapTable = (): ScenarioGame =>
  scenario({ seats: 3 })
    .define(trap)
    .define(SHATTER)
    .define(BANISH)
    .define(EDICT)
    .seat(0)
    .library(...LIBRARY)
    .hand(TRAP, SHATTER.name)
    .battlefield('Forest', 'Sol Ring', 'Grizzly Bears')
    .seat(1)
    .library(...LIBRARY)
    .hand(SHATTER.name, BANISH.name, EDICT.name)
    .battlefield('Sol Ring', 'Grizzly Bears')
    .seat(2)
    .library(...LIBRARY)
    .hand(SHATTER.name)
    .battlefield('Grizzly Bears')
    .at('precombatMain', { active: 0, turn: 3, priority: 1 })
    .build();

/** `seat` casts `name` at the permanent `target` that `controller` controls, and everything resolves. */
function remove(
  g: ScenarioGame,
  seat: 0 | 1 | 2,
  name: string,
  target: string,
  controller: 0 | 1 | 2,
): void {
  g.act(seat).cast(name, {
    targets: [{ name: target, zone: 'battlefield', seat: controller }],
    pay: true,
  });
  g.passAll();
}

describe('the alternative cost of the Trap (CR 118.9, 701.8a, 701.8b)', () => {
  test("an opponent's spell destroys your artifact: the Trap is cast for {G}", () => {
    const g = trapTable();
    remove(g, 1, SHATTER.name, 'Sol Ring', 0);
    g.expect.zone('Sol Ring', 'graveyard', { seat: 0 });
    g.expect.legal(0, { cast: TRAP, alternative: 'payMana' });
    g.act(0).cast(TRAP, { alternative: 'payMana', pay: true });
    g.passAll();
    g.expect.life(1, 39);
    g.expect.life(2, 39);
    g.expect.invariants();
  });

  test('the other opponent counts too (CR 102.3)', () => {
    const g = trapTable();
    g.act(1).pass();
    remove(g, 2, SHATTER.name, 'Sol Ring', 0);
    expect(g.act(0).try.cast(TRAP, { alternative: 'payMana' }).ok).toBe(true);
  });

  test("an opponent's spell destroys your creature: not offered", () => {
    const g = trapTable();
    remove(g, 1, SHATTER.name, 'Grizzly Bears', 0);
    expect(g.act(0).try.cast(TRAP, { alternative: 'payMana' }).ok).toBe(false);
    g.expect.illegal(0, { cast: TRAP, alternative: 'payMana' });
  });

  test("an opponent's spell makes you sacrifice your artifact: not offered (ruling)", () => {
    const g = trapTable();
    g.act(1).cast(EDICT.name, { pay: true });
    g.passAll();
    g.expect.zone('Sol Ring', 'graveyard', { seat: 0 });
    expect(g.act(0).try.cast(TRAP, { alternative: 'payMana' }).ok).toBe(false);
  });

  test("an opponent's spell exiles your artifact: not offered (ruling)", () => {
    const g = trapTable();
    remove(g, 1, BANISH.name, 'Sol Ring', 0);
    expect(g.act(0).try.cast(TRAP, { alternative: 'payMana' }).ok).toBe(false);
  });

  test('a replacement exiles the artifact instead: it was not destroyed, not offered (CR 614.1)', () => {
    const phantom = singleFaceCard({
      name: 'SYNTHETIC Phantom Relic',
      manaCost: ['1'],
      types: ['artifact'],
      colors: [],
      colorIdentity: [],
      oracleText: 'If ~ would be put into a graveyard from anywhere, exile it instead.',
      abilities: [{ kind: 'replacement', replacement: { kind: 'exileInsteadOfGraveyard' } }],
    });
    const g = scenario({ seats: 3 })
      .define(trap)
      .define(SHATTER)
      .define(phantom)
      .seat(0)
      .library(...LIBRARY)
      .hand(TRAP)
      .battlefield('Forest', phantom.name)
      .seat(1)
      .library(...LIBRARY)
      .hand(SHATTER.name)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3, priority: 1 })
      .build();
    remove(g, 1, SHATTER.name, phantom.name, 0);
    g.expect.zone(phantom.name, 'exile', { seat: 0 });
    expect(g.act(0).try.cast(TRAP, { alternative: 'payMana' }).ok).toBe(false);
  });

  test('your own spell destroys your artifact: not offered', () => {
    const g = trapTable();
    g.passAll();
    remove(g, 0, SHATTER.name, 'Sol Ring', 0);
    g.expect.zone('Sol Ring', 'graveyard', { seat: 0 });
    expect(g.act(0).try.cast(TRAP, { alternative: 'payMana' }).ok).toBe(false);
  });

  test("an opponent destroys another opponent's artifact: not offered", () => {
    const g = trapTable();
    g.act(1).pass();
    remove(g, 2, SHATTER.name, 'Sol Ring', 1);
    expect(g.act(0).try.cast(TRAP, { alternative: 'payMana' }).ok).toBe(false);
  });

  test('the condition ends with the turn', () => {
    const g = trapTable();
    remove(g, 1, SHATTER.name, 'Sol Ring', 0);
    expect(g.state.turnLog.destroyed).toHaveLength(1);
    g.advanceTo('upkeep');
    expect(g.state.turnLog.destroyed).toBeUndefined();
  });

  test('the mana cost may always be paid, the condition met or not (ruling)', () => {
    const g = scenario({ seats: 3 })
      .define(trap)
      .seat(0)
      .library(...LIBRARY)
      .hand(TRAP)
      .battlefield('Forest', { count: 6 })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.expect.illegal(0, { cast: TRAP, alternative: 'payMana' });
    g.act(0).cast(TRAP, { pay: true });
    g.passAll();
    g.expect.life(1, 39);
  });

  test('validateCard checks the card types of the condition', () => {
    const face = trap.faces[0];
    if (face === undefined) throw new Error('missing face');
    const bad: CardDefinition = {
      ...trap,
      faces: [
        {
          ...face,
          alternativeCosts: [
            {
              ...trapAlt,
              condition: {
                kind: 'destroyedThisTurn',
                notTypes: ['wizard'],
              } as unknown as Condition,
            },
          ],
        },
      ],
    };
    expect(validateCard(bad).some((i) => i.path.endsWith('notTypes[0]'))).toBe(true);
    expect(validateCard(trap)).toEqual([]);
  });
});
