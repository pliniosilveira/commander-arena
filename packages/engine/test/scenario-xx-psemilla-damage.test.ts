// The damage group of the Psemilla deck (issue 1165), with SYNTHETIC cards that carry the AST the grammar writes for the real ones:
// - "Prevent all damage that would be dealt by enchanted creature." (Temporal Isolation): the static `preventDamageAround` of `dealtByAttached`
//   (CR 615.1, 615.6: the damage is never dealt; CR 303.4: an Aura attached to nothing does nothing);
// - "If an instant or sorcery spell of the chosen color would deal damage to you, it deals that damage to its controller instead." (Harsh Judgment): the replacement
//   `redirectDamage` to `sourceController` (CR 614.9, 120.3, 607.2d);
// - "When this Aura enters, all damage that would be dealt this turn to you and permanents you control is dealt to enchanted creature instead." (Saving Grace): the effect
//   `redirectDamageTo` of the `attached` permanent, fixed as the ability resolves (CR 614.9, 608.2h, 514.2).
// Three-seat cases pin that the controller of the source, not "the other player", gets the redirected damage.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, type GameEvent, validateCard } from '../src/index';
import { scenario, type TargetRef } from '../src/testing/index';

const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const PINGER = 'SYNTHETIC Pinger';
const V33 = 'SYNTHETIC Vanilla 3/3';
const DISPEL = 'SYNTHETIC Dispel Enchantment';
const LIB = Array.from({ length: 8 }, () => 'Plains');

const ofKind = <K extends GameEvent['kind']>(events: readonly GameEvent[], kind: K) =>
  events.filter((e): e is Extract<GameEvent, { kind: K }> => e.kind === kind);
const at = (seat: 0 | 1 | 2): TargetRef[] => [{ player: seat }];

const ISOLATION: CardDefinition = singleFace({
  name: 'SYNTHETIC Isolation Probe',
  manaCost: ['1', 'W'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText:
    'Flash\nEnchant creature\nEnchanted creature has shadow.\nPrevent all damage that would be dealt by enchanted creature.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'flash' } },
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
    {
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: { kind: 'attached', types: ['creature'] },
        keyword: { kind: 'shadow' },
      },
    },
    {
      kind: 'static',
      static: { kind: 'preventDamageAround', scope: 'all', events: 'dealtByAttached' },
    },
  ],
});

const JUDGMENT: CardDefinition = singleFace({
  name: 'SYNTHETIC Judgment Probe',
  manaCost: ['2', 'W', 'W'],
  types: ['enchantment'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText:
    'As this enchantment enters, choose a color.\nIf an instant or sorcery spell of the chosen color would deal damage to you, it deals that damage to its controller instead.',
  abilities: [
    { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'color' } },
    {
      kind: 'replacement',
      replacement: {
        kind: 'redirectDamage',
        you: true,
        to: 'sourceController',
        sources: {
          zone: 'stack',
          stackKind: 'spell',
          anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
          chosenColor: true,
        },
      },
    },
  ],
});

const GRACE: CardDefinition = singleFace({
  name: 'SYNTHETIC Grace Probe',
  manaCost: ['1', 'W'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText:
    'Flash\nEnchant creature you control\nWhen this Aura enters, all damage that would be dealt this turn to you and permanents you control is dealt to enchanted creature instead.\nEnchanted creature gets +0/+3.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'flash' } },
    {
      kind: 'keyword',
      keyword: { kind: 'enchant', filter: { types: ['creature'], controller: 'you' } },
    },
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: { kind: 'redirectDamageTo', to: { kind: 'attached' }, duration: 'untilEndOfTurn' },
    },
    {
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'attached', types: ['creature'] },
        power: 0,
        toughness: 3,
      },
    },
  ],
});

test('the probes are valid cards', () => {
  expect(validateCard(ISOLATION)).toEqual([]);
  expect(validateCard(JUDGMENT)).toEqual([]);
  expect(validateCard(GRACE)).toEqual([]);
});

test('a redirection to the controller of the source needs its sources, and covers "you" alone', () => {
  const withReplacement = (replacement: object): CardDefinition => ({
    ...JUDGMENT,
    faces: [
      {
        ...(JUDGMENT.faces[0] as CardDefinition['faces'][number]),
        abilities: [
          { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'color' } },
          {
            kind: 'replacement',
            replacement,
          } as CardDefinition['faces'][number]['abilities'][number],
        ],
      },
    ],
  });
  expect(
    validateCard(withReplacement({ kind: 'redirectDamage', you: true, to: 'sourceController' })),
  ).not.toEqual([]);
  expect(
    validateCard(
      withReplacement({ kind: 'redirectDamage', you: false, to: 'sourceController', sources: {} }),
    ),
  ).not.toEqual([]);
  expect(
    validateCard(
      withReplacement({ kind: 'redirectDamage', you: true, sources: { colors: ['R'] } }),
    ),
  ).not.toEqual([]);
});

describe('Prevent all damage that would be dealt by enchanted creature', () => {
  test('the combat damage of the enchanted creature is prevented; the creature has shadow', () => {
    const g = scenario()
      .define(ISOLATION)
      .seat(0)
      .library(...LIB)
      .battlefield(V33, { label: 'v' })
      .seat(1)
      .library(...LIB)
      .battlefield(ISOLATION.name, { attachedTo: 'v' })
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.derived('v', { keywords: ['shadow'] });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'v', target: { player: 1 } }]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 40);
  });

  test('its ability damage is prevented; another source of the same player is not', () => {
    const g = scenario({ seats: 3 })
      .define(ISOLATION)
      .seat(0)
      .library(...LIB)
      .battlefield(PINGER, { label: 'p' })
      .battlefield(PINGER, { label: 'q' })
      .seat(1)
      .library(...LIB)
      .battlefield(ISOLATION.name, { attachedTo: 'p' })
      .seat(2)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate('p', { targets: at(2) });
    g.passAll();
    g.expect.life(2, 40);
    g.act(0).activate('q', { targets: at(2) });
    g.passAll();
    g.expect.life(2, 39);
  });

  test('an Aura attached to nothing prevents nothing', () => {
    const g = scenario()
      .define(ISOLATION)
      .seat(0)
      .library(...LIB)
      .battlefield(PINGER, ISOLATION.name)
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(PINGER, { targets: at(1) });
    g.passAll();
    g.expect.life(1, 39);
  });
});

describe('Damage of an instant or sorcery of the chosen color is dealt to its controller instead', () => {
  const table = (color: 'R' | 'U') =>
    scenario({ seats: 3 })
      .define(JUDGMENT)
      .seat(0)
      .library(...LIB)
      .battlefield(JUDGMENT.name, { chosen: { color } })
      .battlefield(BEARS)
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .battlefield('Mountain', 'Mountain', PINGER)
      .hand(BOLT, BOLT)
      .at('precombatMain', { active: 2 })
      .build();

  test('a red instant aimed at the controller deals its damage to the player who cast it (3 seats)', () => {
    const g = table('R');
    const mark = g.mark();
    g.act(2).cast(`${BOLT}[0]`, { pay: true, targets: at(0) });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.life(1, 40);
    g.expect.life(2, 37);
    expect(ofKind(g.eventsSince(mark), 'damageRedirected')[0]).toMatchObject({
      from: { kind: 'player', seat: 0 },
      to: { kind: 'player', seat: 2 },
      amount: 3,
      combat: false,
    });
  });

  test('damage to a permanent of the controller, to another player, or of another color is not redirected', () => {
    const g = table('R');
    g.act(2).cast(`${BOLT}[0]`, { pay: true, targets: [BEARS] });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.act(2).cast(`${BOLT}[0]`, { pay: true, targets: at(1) });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.life(2, 40);
    const blue = table('U');
    blue.act(2).cast(`${BOLT}[0]`, { pay: true, targets: at(0) });
    blue.passAll();
    blue.expect.life(0, 37);
    blue.expect.life(2, 40);
  });

  test('the damage of an ability of a red permanent is not a spell, and is dealt to the controller', () => {
    const g = table('R');
    g.act(2).activate(PINGER, { targets: at(0) });
    g.passAll();
    g.expect.life(0, 39);
    g.expect.life(2, 40);
  });

  test("the controller's own red spell is dealt to them as it would be", () => {
    const g = scenario()
      .define(JUDGMENT)
      .seat(0)
      .library(...LIB)
      .battlefield(JUDGMENT.name, { chosen: { color: 'R' } })
      .battlefield('Mountain')
      .hand(BOLT)
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    const mark = g.mark();
    g.act(0).cast(BOLT, { pay: true, targets: at(0) });
    g.passAll();
    g.expect.life(0, 37);
    expect(ofKind(g.eventsSince(mark), 'damageRedirected')).toEqual([]);
  });
});

describe('When this Aura enters, damage this turn to you and your permanents is dealt to enchanted creature', () => {
  const table = () =>
    scenario({ seats: 3 })
      .define(GRACE)
      .seat(0)
      .library(...LIB)
      .battlefield('Plains', 'Plains', BEARS, V33)
      .hand(GRACE.name)
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .hand(BOLT, BOLT, DISPEL)
      .battlefield('Plains', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();

  const castGrace = (g: ReturnType<typeof table>) => {
    g.act(0).cast(GRACE.name, { pay: true, targets: [V33] });
    // The Aura resolves, then its enters trigger goes on the stack and resolves.
    g.passAll();
    expect(g.state.stack).toEqual([]);
  };

  test('damage to the controller and to their other creature goes to the enchanted creature', () => {
    const g = table();
    castGrace(g);
    const v = g.id(V33);
    const mark = g.mark();
    g.pass(0).pass(1);
    g.act(2).cast(`${BOLT}[0]`, { pay: true, targets: at(0) });
    g.passAll();
    g.expect.life(0, 40);
    // 3 damage marked on the enchanted 3/6.
    expect(g.state.objects[v]?.damage).toBe(3);
    g.pass(0).pass(1);
    g.act(2).cast(`${BOLT}[0]`, { pay: true, targets: [BEARS] });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(V33, 'graveyard', { seat: 0 });
    expect(ofKind(g.eventsSince(mark), 'damageRedirected').map((e) => e.to)).toEqual([
      { kind: 'object', id: v },
      { kind: 'object', id: v },
    ]);
  });

  test('the creature is fixed as the ability resolves: the Aura leaving does not end the effect', () => {
    const g = table();
    castGrace(g);
    const v = g.id(V33);
    g.pass(0).pass(1);
    g.act(2).cast(DISPEL, { pay: true, targets: [GRACE.name] });
    g.passAll();
    g.expect.zone(GRACE.name, 'graveyard', { seat: 0 });
    g.pass(0).pass(1);
    g.act(2).cast(`${BOLT}[0]`, { pay: true, targets: at(0) });
    g.passAll();
    g.expect.life(0, 40);
    // CR 614.9: the 3/3, no longer +0/+3, is dealt the 3 damage and dies.
    expect(g.state.objects[v]).toBeUndefined();
    g.expect.zone(V33, 'graveyard', { seat: 0 });
  });

  test('the effect ends with the turn (CR 514.2)', () => {
    const g = table();
    castGrace(g);
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('precombatMain');
    g.act(1).pass();
    g.act(2).cast(`${BOLT}[0]`, { pay: true, targets: at(0) });
    g.passAll();
    g.expect.life(0, 37);
  });
});
