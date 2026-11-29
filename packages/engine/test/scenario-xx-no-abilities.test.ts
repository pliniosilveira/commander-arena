// Quantum Quandrix deck (Ruxa, Patient Professor): "with no abilities" as an engine filter, and "you may have that creature assign its combat damage as though it weren't blocked".
// Pins: CR 113.12 (a creature with no abilities: an effect that gives an ability ("has flying") takes it out of the group, one that only states a quality ("is red", "can't be blocked")
// does not), CR 613.1f and 613.8 (the group is read after layer 6; "loses all abilities" puts a creature into it), CR 510.1b and 510.1c (who gets a creature's combat damage; as though
// it weren't blocked, all of it goes to what the creature attacks), CR 510.1e (the whole assignment is checked), the ruling that the choice is per creature and never a split.
// Cards: the SYNTHETIC cards of this file (a static "+1/+1" and a static combat rule for "creatures you control with no abilities"), and the real Grizzly Bears and Serra Angel.
import { describe, expect, test } from 'vitest';
import type { Ability, ObjectFilter } from '../src/ast/types';
import { validateCard } from '../src/index';
import { buildDamagePlan, validateAssignments } from '../src/rules/combat';
import { matchesFilter } from '../src/rules/select';
import { patchObject } from '../src/state/ops';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const BEARS = 'Grizzly Bears';
const FLYER = 'Serra Angel';
const LORD = 'SYNTHETIC Plain Lord'; // Creatures you control with no abilities get +1/+1.
const GUIDE = 'SYNTHETIC Unblocked Guide'; // You may have each creature you control with no abilities assign its combat damage as though it weren't blocked.
const GIFT = 'SYNTHETIC Flying Gift'; // Creatures you control have flying.
const STRIP = 'SYNTHETIC Stripper'; // Creatures your opponents control lose all abilities.
const OPPOSING = 'SYNTHETIC Opposing Pro'; // The same +1/+1 and combat rule, for the creatures its controller's opponents control: names no ability granting.
const FATTY = 'SYNTHETIC Plain 4/4';
const CYCLER = 'SYNTHETIC Plain Cycler 2/2'; // cycling {2}: text that works in another zone only
const TWIN = 'SYNTHETIC Plain 4/4 Twin';
const MADMAN = 'SYNTHETIC Madness Bear 2/2'; // madness {B}: a cost the card lists that works only from the hand, no entry of its abilities
const TALKER = 'SYNTHETIC Talker 2/2'; // a mana ability, so it has an ability
const GRAVE_TARGET = 'SYNTHETIC Graveyard Vanilla 3/3';
const FILLER = Array.from({ length: 12 }, () => 'Plains');

const noAbilities: ObjectFilter = { types: ['creature'], controller: 'you', noAbilities: true };

const enchantment = (name: string, abilities: readonly Ability[]) =>
  singleFaceCard({
    name,
    manaCost: ['1'],
    types: ['enchantment'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    abilities,
  });

const creature = (
  name: string,
  power: number,
  toughness: number,
  abilities: readonly Ability[] = [],
) =>
  singleFaceCard({
    name,
    manaCost: ['1'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power,
    toughness,
    oracleText: '',
    abilities,
  });

const lord = enchantment(LORD, [
  {
    kind: 'static',
    static: {
      kind: 'modifyPt',
      subject: { kind: 'filter', filter: noAbilities },
      power: 1,
      toughness: 1,
    },
  },
]);
const guide = enchantment(GUIDE, [
  {
    kind: 'static',
    static: {
      kind: 'restriction',
      subject: { kind: 'filter', filter: noAbilities },
      restriction: 'mayAssignDamageAsUnblocked',
    },
  },
]);
const gift = enchantment(GIFT, [
  {
    kind: 'static',
    static: {
      kind: 'grantKeyword',
      subject: { kind: 'filter', filter: { types: ['creature'], controller: 'you' } },
      keyword: { kind: 'flying' },
    },
  },
]);
const strip = enchantment(STRIP, [
  {
    kind: 'static',
    static: {
      kind: 'loseAllAbilities',
      subject: { kind: 'filter', filter: { types: ['creature'], controller: 'opponent' } },
    },
  },
]);
const opposing = enchantment(OPPOSING, [
  {
    kind: 'static',
    static: {
      kind: 'modifyPt',
      subject: {
        kind: 'filter',
        filter: { types: ['creature'], controller: 'opponent', noAbilities: true },
      },
      power: 1,
      toughness: 1,
    },
  },
]);
const cards = [
  lord,
  guide,
  gift,
  strip,
  opposing,
  creature(FATTY, 4, 4),
  creature(TWIN, 4, 4),
  creature(CYCLER, 2, 2, [
    { kind: 'keyword', keyword: { kind: 'cycling', cost: [{ kind: 'mana', symbols: ['2'] }] } },
  ]),
  creature(TALKER, 2, 2, [
    { kind: 'mana', cost: [{ kind: 'tap' }], production: { kind: 'fixed', mana: ['G'] } },
  ]),
  singleFaceCard({
    name: MADMAN,
    manaCost: ['1'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power: 2,
    toughness: 2,
    oracleText: '',
    alternativeCosts: [{ kind: 'madness', cost: [{ kind: 'mana', symbols: ['B'] }] }],
  }),
  singleFaceCard({
    name: GRAVE_TARGET,
    manaCost: ['1'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power: 3,
    toughness: 3,
    oracleText: '',
  }),
];

function build(setup: (b: ReturnType<typeof scenario>) => void, seats = 2) {
  let b = scenario({ seats });
  for (const c of cards) b = b.define(c);
  setup(b);
  return b;
}

describe('the cards are valid', () => {
  test.each(cards.filter((c) => c.name.startsWith('SYNTHETIC')).map((c) => [c.name, c] as const))(
    '%s',
    (_name, card) => {
      const issues = validateCard(card);
      if (issues.length > 0) throw new Error(JSON.stringify(issues));
    },
  );

  test('"no abilities" cannot name the subject of a static ability that gives an ability (CR 613.8)', () => {
    const bad = enchantment('SYNTHETIC Bad Gift', [
      {
        kind: 'static',
        static: {
          kind: 'grantKeyword',
          subject: { kind: 'filter', filter: noAbilities },
          keyword: { kind: 'flying' },
        },
      },
    ]);
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });
});

describe('"Creatures you control with no abilities get +1/+1." (CR 113.12, 613.8)', () => {
  test('a vanilla creature gets it, a creature with a keyword, a triggered ability or an ability that works only in another zone does not', () => {
    const g = build((b) => {
      b.seat(0)
        .battlefield(LORD, BEARS, FLYER, TALKER, CYCLER, MADMAN)
        .library(...FILLER);
      b.seat(1).library(...FILLER);
    })
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(BEARS, 3, 3);
    g.expect.pt(FLYER, 4, 4);
    g.expect.pt(TALKER, 2, 2);
    // Cycling works only from the hand, and it still is an ability of the card (the ruling of 2021-04-16).
    g.expect.pt(CYCLER, 2, 2);
    // Madness is a cost the card lists, not an ability on the battlefield; it is rules text all the same.
    g.expect.pt(MADMAN, 2, 2);
  });

  test('an ability another effect gives takes the creature out of the group (CR 113.12: "has flying")', () => {
    const g = build((b) => {
      b.seat(0)
        .battlefield(LORD, GIFT, BEARS)
        .library(...FILLER);
      b.seat(1).library(...FILLER);
    })
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(BEARS, 2, 2);
  });

  test('the order on the battlefield does not matter: a grant that comes later still reaches it (CR 613.8)', () => {
    const g = build((b) => {
      b.seat(0)
        .battlefield(GIFT, LORD, BEARS)
        .library(...FILLER);
      b.seat(1).library(...FILLER);
    })
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(BEARS, 2, 2);
  });

  test('the group is whatever matches now: Ruxa-like effects follow the board (CR 611.3a)', () => {
    const g = build((b) => {
      b.seat(0)
        .battlefield(STRIP, OPPOSING)
        .library(...FILLER);
      b.seat(1)
        .battlefield(FLYER)
        .library(...FILLER);
    })
      .at('precombatMain', { active: 0 })
      .build();
    // The Angel (seat 1) has lost its abilities to STRIP, so seat 0's OPPOSING (for opponents' creatures with no abilities) gives it +1/+1.
    g.expect.pt(FLYER, 5, 5);
  });

  test('an effect that only states a quality gives no ability (CR 113.12): the creature still gets it', () => {
    const g = build((b) => {
      b.seat(0)
        .battlefield(LORD, GUIDE, BEARS)
        .library(...FILLER);
      b.seat(1).library(...FILLER);
    })
      .at('precombatMain', { active: 0 })
      .build();
    // The combat rule of GUIDE is a restriction, not an ability: it does not take the creature out of the group.
    g.expect.pt(BEARS, 3, 3);
  });

  test('a creature that other players control is not affected (controller: you)', () => {
    const g = build((b) => {
      b.seat(0)
        .battlefield(LORD)
        .library(...FILLER);
      b.seat(1)
        .battlefield(BEARS)
        .library(...FILLER);
    })
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(BEARS, 2, 2);
  });
});

describe('"you may have that creature assign its combat damage as though it weren\'t blocked" (CR 510.1b, 510.1c)', () => {
  function blocked(
    seats: 2 | 3,
    setup: (b: ReturnType<typeof scenario>) => void,
    attacker: string,
    blockers: readonly string[],
  ) {
    const g = build(setup, seats).at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(attacker, { player: seats - 1 });
    g.advanceTo('declareBlockers');
    g.act(seats - 1).declareBlockers(blockers.map((blocker) => ({ blocker, attacker })));
    g.passAll();
    return g;
  }

  test('a blocked creature of the group asks, and all of its damage may go to the player', () => {
    const g = blocked(
      2,
      (b) => {
        b.seat(0)
          .battlefield(GUIDE, FATTY)
          .library(...FILLER);
        b.seat(1)
          .battlefield(BEARS)
          .library(...FILLER);
      },
      FATTY,
      [BEARS],
    );
    g.expect.pending('assignDamage', 0);
    const d = g.state.pending;
    if (d?.kind !== 'assignDamage') throw new Error('expected assignDamage');
    expect(d.choices[0]).toMatchObject({ power: 4, asUnblocked: { kind: 'player', seat: 1 } });
    g.act(0).assignDamage([{ from: FATTY, to: { player: 1 }, amount: 4 }]);
    g.expect.life(1, 36);
    // The blocker was dealt nothing, and still deals its own damage to the attacker.
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.damage(FATTY, 2);
  });

  test('or to the blocker, as a blocked creature does (the choice is "you may")', () => {
    const g = blocked(
      2,
      (b) => {
        b.seat(0)
          .battlefield(GUIDE, FATTY)
          .library(...FILLER);
        b.seat(1)
          .battlefield(BEARS)
          .library(...FILLER);
      },
      FATTY,
      [BEARS],
    );
    g.act(0).assignDamage([{ from: FATTY, to: BEARS, amount: 4 }]);
    g.expect.life(1, 40);
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  });

  test('never a split between the blocker and the player (the ruling of 2021-04-16)', () => {
    const g = blocked(
      2,
      (b) => {
        b.seat(0)
          .battlefield(GUIDE, FATTY)
          .library(...FILLER);
        b.seat(1)
          .battlefield(BEARS)
          .library(...FILLER);
      },
      FATTY,
      [BEARS],
    );
    g.expect.illegal(0, {
      assignDamage: [
        { from: FATTY, to: BEARS, amount: 2 },
        { from: FATTY, to: { player: 1 }, amount: 2 },
      ],
    });
    g.expect.illegal(0, { assignDamage: [{ from: FATTY, to: { player: 1 }, amount: 3 }] });
  });

  test('with two blockers: all of it to the player, or the usual division between them', () => {
    const g = blocked(
      2,
      (b) => {
        b.seat(0)
          .battlefield(GUIDE, FATTY)
          .library(...FILLER);
        b.seat(1)
          .battlefield(BEARS, { count: 2 })
          .library(...FILLER);
      },
      FATTY,
      [`${BEARS}[0]`, `${BEARS}[1]`],
    );
    g.expect.illegal(0, {
      assignDamage: [
        { from: FATTY, to: `${BEARS}[0]`, amount: 2 },
        { from: FATTY, to: { player: 1 }, amount: 2 },
      ],
    });
    g.act(0).assignDamage([{ from: FATTY, to: { player: 1 }, amount: 4 }]);
    g.expect.life(1, 36);
  });

  test('each creature chooses for itself, just before it deals damage', () => {
    const g = build((b) => {
      b.seat(0)
        .battlefield(GUIDE, FATTY, TWIN)
        .library(...FILLER);
      b.seat(1)
        .battlefield(BEARS, { count: 2 })
        .library(...FILLER);
    })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([FATTY, TWIN]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([
      { blocker: `${BEARS}[0]`, attacker: FATTY },
      { blocker: `${BEARS}[1]`, attacker: TWIN },
    ]);
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'assignDamage') throw new Error('expected assignDamage');
    expect(d.choices.map((c) => c.asUnblocked)).toEqual([
      { kind: 'player', seat: 1 },
      { kind: 'player', seat: 1 },
    ]);
    // One goes to the player, the other to its blocker: a decision for each creature.
    g.act(0).assignDamage([
      { from: FATTY, to: { player: 1 }, amount: 4 },
      { from: TWIN, to: `${BEARS}[1]`, amount: 4 },
    ]);
    g.expect.life(1, 36);
    expect(g.find({ name: BEARS, zone: 'graveyard' })).toHaveLength(1);
    expect(g.find({ name: BEARS, zone: 'battlefield' })).toHaveLength(1);
  });

  test('an unblocked creature of the group asks nothing (CR 510.1b)', () => {
    const g = build((b) => {
      b.seat(0)
        .battlefield(GUIDE, FATTY)
        .library(...FILLER);
      b.seat(1).library(...FILLER);
    })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(FATTY);
    g.advanceTo('declareBlockers');
    g.passAll();
    g.expect.life(1, 36);
  });

  test('at a table of three the damage goes to the player the creature attacks', () => {
    const g = blocked(
      3,
      (b) => {
        b.seat(0)
          .battlefield(GUIDE, FATTY)
          .library(...FILLER);
        b.seat(1).library(...FILLER);
        b.seat(2)
          .battlefield(BEARS)
          .library(...FILLER);
      },
      FATTY,
      [BEARS],
    );
    const d = g.state.pending;
    if (d?.kind !== 'assignDamage') throw new Error('expected assignDamage');
    expect(d.choices[0]?.asUnblocked).toEqual({ kind: 'player', seat: 2 });
    g.act(0).assignDamage([{ from: FATTY, to: { player: 2 }, amount: 4 }]);
    g.expect.life(2, 36);
    g.expect.life(1, 40);
  });

  test("a creature whose blockers all left combat may still assign as though it weren't blocked (CR 510.1c)", () => {
    const g = build((b) => {
      b.seat(0)
        .battlefield(GUIDE, FATTY)
        .library(...FILLER);
      b.seat(1)
        .battlefield(BEARS)
        .library(...FILLER);
    })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(FATTY);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: BEARS, attacker: FATTY }]);
    // The blocker leaves the battlefield before combat damage.
    const gone = patchObject(g.state, g.id(BEARS), { zone: 'graveyard' });
    const plan = buildDamagePlan(gone, 'regular');
    expect(plan.auto).toEqual([]);
    expect(plan.choices).toHaveLength(1);
    expect(plan.choices[0]).toMatchObject({
      blockers: [],
      asUnblocked: { kind: 'player', seat: 1 },
    });
    // Nothing assigned is legal (the usual rule), all of it to the player is too (as though it weren't blocked); a part of it is not.
    expect(validateAssignments(plan.choices, [])).toBeNull();
    expect(
      validateAssignments(plan.choices, [
        { source: g.id(FATTY), to: { kind: 'player', seat: 1 }, amount: 4 },
      ]),
    ).toBeNull();
    expect(
      validateAssignments(plan.choices, [
        { source: g.id(FATTY), to: { kind: 'player', seat: 1 }, amount: 3 },
      ]),
    ).not.toBeNull();
  });

  test('a blocked creature with an ability is not asked: it assigns to its blocker (CR 510.1c)', () => {
    const g = blocked(
      2,
      (b) => {
        b.seat(0)
          .battlefield(GUIDE, TALKER)
          .library(...FILLER);
        b.seat(1)
          .battlefield(BEARS)
          .library(...FILLER);
      },
      TALKER,
      [BEARS],
    );
    expect(g.state.pending?.kind).not.toBe('assignDamage');
    g.expect.life(1, 40);
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  });
});

describe('a card with no abilities in a graveyard (CR 113.12, 613.1f)', () => {
  test('a card that prints no text has none; one that prints cycling has one', () => {
    const g = build((b) => {
      b.seat(0)
        .graveyard(GRAVE_TARGET, CYCLER, FLYER, MADMAN)
        .library(...FILLER);
      b.seat(1).library(...FILLER);
    })
      .at('precombatMain', { active: 0 })
      .build();
    const wanted = (name: string) =>
      g
        .find({ name })
        .some((o) =>
          matchesFilter(
            g.state,
            o,
            { zone: 'graveyard', types: ['creature'], noAbilities: true },
            { controller: 0, source: null },
          ),
        );
    expect(wanted(GRAVE_TARGET)).toBe(true);
    expect(wanted(CYCLER)).toBe(false);
    expect(wanted(FLYER)).toBe(false);
    expect(wanted(MADMAN)).toBe(false);
  });
});
