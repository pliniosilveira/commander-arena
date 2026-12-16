// "Enchanted creature is legendary" / "Equipped creature is legendary" (On Serra's Wings): the static `setTypes` with `supertypes`, added to
// the supertypes the permanent an Aura or Equipment is attached to has, in layer 4.
// Pins: CR 205.4a (a supertype is added; a type change never takes one away), CR 613.1d (layer 4), CR 704.5j (the legend rule reads the supertype
// the permanent has now, two legendary permanents of one name under one controller), CR 301.5 and 303.4 (what is attached), CR 604.1 and 613.1f
// (losing abilities does not take a supertype: it is not an ability), CR 102.2 (three seats: the rule is per controller).
// Rulings of On Serra's Wings (2018-04-27): the legend rule applies to the enchanted creatures and to the Aura at once when it is legendary
// too; with only one of two same-name permanents legendary, the rule does not apply.
// Cards are SYNTHETIC (defined in this file) or real fixtures (Grizzly Bears, Serra Angel); the Elk Aura is a SYNTHETIC fixture.
import { describe, expect, test } from 'vitest';
import { type ObjectId, syntheticCard, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { choosePermanentDecision } from './pending-helpers';

const LEGEND_AURA = 'SYNTHETIC Legend Aura';
const LEGENDARY_AURA = 'SYNTHETIC Legendary Legend Aura';
const LEGEND_BLADE = 'SYNTHETIC Legend Blade';
const ELK_AURA = 'SYNTHETIC Elk Aura';
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const KNIGHT = 'SYNTHETIC Legendary Knight';

const ENCHANT = { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } };
const ATTACHED = { kind: 'attached' } as const;
const LEGENDARY_STATIC = {
  kind: 'static',
  static: { kind: 'setTypes', subject: ATTACHED, additive: true, supertypes: ['legendary'] },
} as const;
const PLUS_ONE = {
  kind: 'static',
  static: { kind: 'modifyPt', subject: ATTACHED, power: 1, toughness: 1 },
} as const;

const aura = (name: string, supertypes: readonly 'legendary'[]) =>
  singleFaceCard({
    name,
    manaCost: ['3', 'W'],
    supertypes,
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'Enchant creature. Enchanted creature is legendary and gets +1/+1.',
    abilities: [ENCHANT, LEGENDARY_STATIC, PLUS_ONE],
  } as Parameters<typeof singleFaceCard>[0]);

const blade = singleFaceCard({
  name: LEGEND_BLADE,
  manaCost: ['2'],
  types: ['artifact'],
  subtypes: ['Equipment'],
  colors: [],
  colorIdentity: [],
  oracleText: 'Equipped creature is legendary. Equip {1}',
  abilities: [
    LEGENDARY_STATIC,
    { kind: 'keyword', keyword: { kind: 'equip', cost: [{ kind: 'mana', symbols: ['1'] }] } },
  ],
} as Parameters<typeof singleFaceCard>[0]);

const knight = singleFaceCard({
  name: KNIGHT,
  manaCost: ['2', 'W'],
  supertypes: ['legendary'],
  types: ['creature'],
  subtypes: ['Knight'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 3,
  toughness: 3,
  oracleText: '',
  abilities: [],
});

type Builder = ReturnType<typeof scenario>;
const defined = (b: Builder) =>
  b
    .define(aura(LEGEND_AURA, []))
    .define(aura(LEGENDARY_AURA, ['legendary']))
    .define(blade)
    .define(knight);

const FILLER = ['Plains', 'Plains', 'Plains'] as const;
const settle = (g: ScenarioGame): void => {
  g.act(0).pass();
};

const supertypesOf = (g: ScenarioGame, label: string) =>
  derive(g.state, g.object(label)).supertypes;

describe('the cards are valid', () => {
  test.each([
    [LEGEND_AURA, aura(LEGEND_AURA, [])],
    [LEGENDARY_AURA, aura(LEGENDARY_AURA, ['legendary'])],
    [LEGEND_BLADE, blade],
    [KNIGHT, knight],
  ])('%s', (_name, card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('a creature that is enchanted (CR 205.4a, 613.1d)', () => {
  test('is legendary, keeps its card types and subtypes, and gets the +1/+1', () => {
    const g = defined(scenario().seat(0))
      .battlefield(ANGEL, { label: 'angel' })
      .battlefield(LEGEND_AURA, { attachedTo: 'angel' })
      .build();
    g.expect.derived('angel', {
      types: ['creature'],
      supertypes: ['legendary'],
      subtypes: ['Angel'],
      keywords: ['flying', 'vigilance'],
    });
    g.expect.pt('angel', 5, 5);
  });

  test('a creature next to it is not', () => {
    const g = defined(scenario().seat(0))
      .battlefield(ANGEL, { label: 'angel' })
      .battlefield(ANGEL, { label: 'other' })
      .battlefield(LEGEND_AURA, { attachedTo: 'angel' })
      .build();
    expect(supertypesOf(g, 'other')).toEqual([]);
    expect(supertypesOf(g, 'angel')).toEqual(['legendary']);
  });

  test('a supertype it already had is not listed twice', () => {
    const g = defined(scenario().seat(0))
      .battlefield(KNIGHT, { label: 'knight' })
      .battlefield(LEGEND_AURA, { attachedTo: 'knight' })
      .build();
    expect(supertypesOf(g, 'knight')).toEqual(['legendary']);
  });

  test('a type change does not take it away, nor does losing all abilities (CR 205.4a, 613.1f)', () => {
    const g = defined(scenario().seat(0))
      .battlefield(BEARS, { label: 'bears' })
      .battlefield(LEGEND_AURA, { attachedTo: 'bears' })
      .battlefield(ELK_AURA, { attachedTo: 'bears' })
      .build();
    g.expect.derived('bears', { subtypes: ['Elk'], supertypes: ['legendary'], keywords: [] });
  });

  test('the same on an Equipment that moves: only the equipped creature is legendary (CR 301.5)', () => {
    const g = defined(scenario().seat(0))
      .battlefield(LEGEND_BLADE, 'Forest', 'Forest')
      .battlefield(ANGEL, { label: 'angel' })
      .battlefield(BEARS, { label: 'bears' })
      .build();
    expect(supertypesOf(g, 'angel')).toEqual([]);
    g.act(0).activate(LEGEND_BLADE, { targets: ['angel'], pay: true });
    g.passAll();
    expect(supertypesOf(g, 'angel')).toEqual(['legendary']);
    g.act(0).activate(LEGEND_BLADE, { targets: ['bears'], pay: true });
    g.passAll();
    expect(supertypesOf(g, 'angel')).toEqual([]);
    expect(supertypesOf(g, 'bears')).toEqual(['legendary']);
  });
});

describe('the legend rule reads it (CR 704.5j)', () => {
  const twoBears = (extra: (b: Builder) => Builder = (b) => b) =>
    extra(
      defined(
        scenario()
          .seat(0)
          .library(...FILLER),
      )
        .battlefield(BEARS, { label: 'a' })
        .battlefield(BEARS, { label: 'b' })
        .battlefield(LEGEND_AURA, { attachedTo: 'a' })
        .battlefield(LEGEND_AURA, { attachedTo: 'b' }),
    ).build();

  test('two enchanted creatures of one name under one controller: its controller keeps one', () => {
    const g = twoBears();
    settle(g);
    g.expect.pending('choosePermanent', 0);
    const d = choosePermanentDecision(g);
    expect(d.purpose).toBe('legendRule');
    expect([...d.legal].sort()).toEqual([g.id('a'), g.id('b')].sort());
    g.act(0).choosePermanents('a');
    expect(g.object('a').zone).toBe('battlefield');
    expect(g.object('b').zone).toBe('graveyard');
  });

  test('with only one of the two enchanted the rule does not apply', () => {
    const g = defined(
      scenario()
        .seat(0)
        .library(...FILLER),
    )
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b' })
      .battlefield(LEGEND_AURA, { attachedTo: 'a' })
      .build();
    settle(g);
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.object('a').zone).toBe('battlefield');
    expect(g.object('b').zone).toBe('battlefield');
  });

  test('two legendary Auras on two enchanted creatures: the player keeps one creature with its Aura (the ruling)', () => {
    const g = defined(
      scenario()
        .seat(0)
        .library(...FILLER),
    )
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b' })
      .battlefield(LEGENDARY_AURA, { attachedTo: 'a', label: 'wa' })
      .battlefield(LEGENDARY_AURA, { attachedTo: 'b', label: 'wb' })
      .build();
    settle(g);
    // The engine asks one group of duplicates at a time and checks again after each answer (`rules/sba.ts`): whichever group comes first, keeping `a` and `wa` ends the same.
    const keep = [g.id('a'), g.id('wa')];
    for (let i = 0; i < 4 && g.state.pending?.kind === 'choosePermanent'; i++) {
      const d = choosePermanentDecision(g);
      expect(d.purpose).toBe('legendRule');
      const mine = d.legal.find((id) => keep.includes(id));
      g.act(0).choose({ kind: 'choosePermanents', objects: [mine as ObjectId] });
    }
    expect(g.object('wa').zone).toBe('battlefield');
    expect(g.object('wb').zone).toBe('graveyard');
    expect(g.object('a').zone).toBe('battlefield');
    expect(g.object('b').zone).toBe('graveyard');
  });

  test('three seats: the rule is per controller, so one legend each under three controllers stays', () => {
    const g = defined(
      scenario({ seats: 3 })
        .seat(0)
        .library(...FILLER),
    )
      .battlefield(BEARS, { label: 'a' })
      .battlefield(LEGEND_AURA, { attachedTo: 'a' })
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS, { label: 'b' })
      .battlefield(LEGEND_AURA, { attachedTo: 'b' })
      .seat(2)
      .library(...FILLER)
      .battlefield(BEARS, { label: 'c' })
      .battlefield(LEGEND_AURA, { attachedTo: 'c' })
      .build();
    settle(g);
    expect(g.state.pending?.kind).toBe('priority');
    for (const label of ['a', 'b', 'c']) {
      expect(supertypesOf(g, label)).toEqual(['legendary']);
      expect(g.object(label).zone).toBe('battlefield');
    }
  });

  test('three seats: Auras of seat 0 on two creatures of seat 1: seat 1, their controller, is asked (CR 704.5j)', () => {
    const g = defined(
      scenario({ seats: 3 })
        .seat(1)
        .library(...FILLER),
    )
      .battlefield(BEARS, { label: 'theirs' })
      .battlefield(BEARS, { label: 'theirs2' })
      .seat(0)
      .library(...FILLER)
      .battlefield(BEARS, { label: 'mine' })
      .battlefield(LEGEND_AURA, { attachedTo: 'theirs' })
      .battlefield(LEGEND_AURA, { attachedTo: 'theirs2' })
      .seat(2)
      .library(...FILLER)
      .build();
    settle(g);
    g.expect.pending('choosePermanent', 1);
    expect([...choosePermanentDecision(g).legal].sort()).toEqual(
      [g.id('theirs'), g.id('theirs2')].sort(),
    );
    expect(supertypesOf(g, 'mine')).toEqual([]);
  });
});

describe('validation (CR 205.4a)', () => {
  const withStatic = (s: object) =>
    ({
      ...syntheticCard(ELK_AURA),
      faces: [
        {
          ...syntheticCard(ELK_AURA).faces[0],
          abilities: [ENCHANT, { kind: 'static', static: s }],
        },
      ],
    }) as unknown as Parameters<typeof validateCard>[0];

  test('supertypes alone, added, are valid', () => {
    expect(
      validateCard(
        withStatic({
          kind: 'setTypes',
          subject: ATTACHED,
          additive: true,
          supertypes: ['legendary'],
        }),
      ),
    ).toEqual([]);
  });

  test('supertypes need the additive form, a non-empty list and real supertypes', () => {
    for (const bad of [
      { kind: 'setTypes', subject: ATTACHED, supertypes: ['legendary'] },
      { kind: 'setTypes', subject: ATTACHED, additive: true, supertypes: [] },
      { kind: 'setTypes', subject: ATTACHED, additive: true, supertypes: ['mighty'] },
      { kind: 'setTypes', subject: ATTACHED, additive: true },
    ]) {
      expect(validateCard(withStatic(bad)), JSON.stringify(bad)).not.toEqual([]);
    }
  });
});
