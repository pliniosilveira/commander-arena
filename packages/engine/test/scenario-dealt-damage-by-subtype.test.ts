// "Whenever another creature dealt damage this turn by a Spider you controlled dies, create a token that's a copy of that creature, except it's a Food artifact with
// \"{2}, {T}, Sacrifice this token: You gain 3 life,\" and it loses all other card types." (Shelob, Child of Ungoliant; CR 120.3, 113.7a, 400.7, 603.10a, 707.2, 707.9a, 707.9b,
// 205.1a). The cards below are SYNTHETIC, defined in this file.
import { describe, expect, test } from 'vitest';
import type { Ability, ObjectFilter } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { SUPPORTED_FEATURES, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const PING: Ability = {
  kind: 'activated',
  cost: [{ kind: 'mana', symbols: ['R'] }],
  targets: [
    { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
  ],
  effect: { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
};

const FOOD_ABILITY: Ability = {
  kind: 'activated',
  cost: [
    { kind: 'mana', symbols: ['2'] },
    { kind: 'tap' },
    { kind: 'sacrifice', what: { kind: 'this' } },
  ],
  effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
};

const DIED: ObjectFilter = {
  types: ['creature'],
  other: true,
  dealtDamageThisTurnBy: { subtypes: ['Spider'], controller: 'you' },
};

const MATRON = singleFace({
  name: 'SYNTHETIC Brood Matron',
  manaCost: ['4', 'B', 'G'],
  types: ['creature'],
  subtypes: ['Spider', 'Demon'],
  colors: ['B', 'G'],
  colorIdentity: ['B', 'G'],
  power: 8,
  toughness: 8,
  oracleText:
    'Whenever another creature dealt damage this turn by a Spider you controlled dies, create a token that\u2019s a copy of that creature, except it\u2019s a Food artifact with "{2}, {T}, Sacrifice this token: You gain 3 life," and it loses all other card types.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'dies', what: DIED },
      effect: {
        kind: 'createToken',
        token: {
          kind: 'copyOf',
          object: { kind: 'triggerSubject' },
          setTypes: ['artifact'],
          addSubtypes: ['Food'],
          abilities: [FOOD_ABILITY],
        },
        count: 1,
      },
    },
  ],
});

const pinger = (name: string, subtypes: readonly string[]) =>
  singleFace({
    name,
    manaCost: ['R'],
    types: ['creature'],
    subtypes,
    colors: ['R'],
    colorIdentity: ['R'],
    power: 1,
    toughness: 1,
    oracleText: '{R}: This creature deals 1 damage to target creature.',
    abilities: [PING],
  });

const SPIDER = pinger('SYNTHETIC Stinging Spider', ['Spider']);
const DRAKE = pinger('SYNTHETIC Stinging Drake', ['Drake']);

const LIBRARY = Array.from({ length: 12 }, () => 'Plains');
const BOLT = 'Lightning Bolt';
const ANGEL = 'Serra Angel'; // 4/4 flying, vigilance Angel

const board = (active: 0 | 1 = 0) =>
  scenario({ seats: 3 })
    .define(MATRON)
    .define(SPIDER)
    .define(DRAKE)
    .seat(0)
    .library(...LIBRARY)
    .hand(BOLT, BOLT)
    .battlefield('Mountain', { count: 4 })
    .battlefield(MATRON.name, { label: 'matron' })
    .battlefield(SPIDER.name, { label: 'spider' })
    .battlefield(DRAKE.name, { label: 'drake' })
    .seat(1)
    .library(...LIBRARY)
    .hand(BOLT)
    .battlefield('Mountain', { count: 2 })
    .battlefield(SPIDER.name, { label: 'theirSpider' })
    .seat(2)
    .library(...LIBRARY)
    .battlefield(ANGEL, { label: 'angel' })
    .at('precombatMain', { active })
    .build();

type Game = ReturnType<typeof board>;
const activate = (g: Game, seat: 0 | 1, by: string, target: string) => {
  g.act(seat).activate(by, { targets: [target], pay: true });
  g.passAll();
};
const bolt = (g: Game, seat: 0 | 1, target: string) => {
  g.act(seat).cast({ name: BOLT, zone: 'hand', seat, nth: 0 } as never, {
    targets: [target],
    pay: true,
  });
  g.passAll();
};
const zoneOf = (g: Game, ref: string) => g.state.objects[g.id(ref)]?.zone;
const tokens = (g: Game) =>
  Object.values(g.state.objects).filter(
    (o) => o.zone === 'battlefield' && o.token !== undefined && o.token !== null,
  );

describe('a creature dealt damage this turn by a Spider you controlled dies (CR 120.3, 113.7a, 603.10a)', () => {
  test('the card is valid and the filter is a listed feature', () => {
    expect(validateCard(MATRON)).toEqual([]);
    expect(SUPPORTED_FEATURES.selectorKinds).toContain('dealtDamageThisTurnBy');
  });

  test('a Spider of yours dealt it damage, another source finished it: a Food copy of it (CR 707.9b, 205.1a)', () => {
    const g = board();
    activate(g, 0, 'spider', 'angel');
    bolt(g, 0, 'angel');
    expect(zoneOf(g, 'angel')).toBe('graveyard');
    const made = tokens(g);
    expect(made).toHaveLength(1);
    // CR 707.9b: a Food artifact and nothing else; its creature types go with the creature type, its abilities stay (CR 707.2).
    g.expect.derived(
      { name: ANGEL, zone: 'battlefield' },
      { types: ['artifact'], subtypes: ['Food'], keywords: ['flying', 'vigilance'] },
    );
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the Food ability of the copy gains 3 life (CR 707.9a)', () => {
    const g = board();
    activate(g, 0, 'spider', 'angel');
    bolt(g, 0, 'angel');
    const life = g.state.seats[0]?.life ?? 0;
    // Two Mountains are left after the ping and the Bolt.
    g.act(0).activate({ name: ANGEL, zone: 'battlefield' }, { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(life + 3);
    expect(tokens(g)).toHaveLength(0);
  });

  test('only damage by a source of another kind: no token', () => {
    const g = board();
    activate(g, 0, 'drake', 'angel');
    bolt(g, 0, 'angel');
    expect(zoneOf(g, 'angel')).toBe('graveyard');
    expect(tokens(g)).toHaveLength(0);
  });

  test('a Spider an opponent controlled dealt the damage: no token for you (three seats)', () => {
    const g = board(1);
    activate(g, 1, 'theirSpider', 'angel');
    bolt(g, 1, 'angel');
    expect(zoneOf(g, 'angel')).toBe('graveyard');
    expect(tokens(g)).toHaveLength(0);
  });

  test('the Spider left the battlefield before the creature died: it still counts as it was (CR 113.7a)', () => {
    const g = board();
    activate(g, 0, 'spider', 'angel');
    bolt(g, 0, 'spider');
    expect(zoneOf(g, 'spider')).toBe('graveyard');
    bolt(g, 0, 'angel');
    expect(zoneOf(g, 'angel')).toBe('graveyard');
    // The Spider died too, but it was dealt damage by a Lightning Bolt only.
    expect(tokens(g)).toHaveLength(1);
    g.expect.derived({ name: ANGEL, zone: 'battlefield' }, { types: ['artifact'] });
  });

  test('the damage is not remembered into the next turn', () => {
    const g = board();
    activate(g, 0, 'spider', 'angel');
    expect(g.state.turnLog.damagedObjectsBy).toEqual([
      expect.objectContaining({ subtypes: ['Spider'], controller: 0 }),
    ]);
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.turnLog.damagedObjectsBy ?? []).toEqual([]);
  });

  test('the filter needs a subtype and reads the controller of the ability only', () => {
    const bad = (spec: unknown) =>
      validateCard({
        ...MATRON,
        faces: MATRON.faces.map((f) => ({
          ...f,
          abilities: [
            {
              kind: 'triggered',
              trigger: {
                kind: 'dies',
                what: { types: ['creature'], dealtDamageThisTurnBy: spec },
              },
              effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
            } as Ability,
          ],
        })),
      });
    expect(bad({ subtypes: [], controller: 'you' })).not.toEqual([]);
    expect(bad({ subtypes: ['Spider'], controller: 'opponent' })).not.toEqual([]);
    expect(bad({ subtypes: ['Spider'], controller: 'you' })).toEqual([]);
  });
});
