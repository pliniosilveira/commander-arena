// "Whenever a player attacks one or more of your opponents, that attacking player creates a Treasure token. / If you would create one or more Treasure tokens, instead create those
// tokens plus an additional Treasure token. / Sacrifice five Treasures: Put five +1/+1 counters on ~." (Jolene, the Plunder Queen; the card here is SYNTHETIC, built from the AST
// the parser lowers the real text to: packages/cards/test/parser-jolene.test.ts).
// Pins: CR 508.1b and 508.6 (a creature attacks a player, or a planeswalker or battle, which is no attack on its controller), CR 603.2c (one trigger for the declaration, however many
// creatures and opponents it attacks), CR 614.1a and 614.5 (a replacement effect of Jolene applies to the tokens her controller would create, once), CR 111.10a (Treasure), CR 602.1
// (the sacrifice-five cost), CR 101.4 / three and four seats (the attacker may be Jolene's controller or any opponent; an attack on Jolene's controller is no attack on one of her
// controller's opponents).
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const JOLENE = 'SYNTHETIC Jolene';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const BEARS = 'Grizzly Bears';
const HAWK = "Healer's Hawk";
const PAIR = 'SYNTHETIC Treasure Pair'; // two Treasure tokens
const MUSTER = 'SYNTHETIC Muster Call'; // two tapped 1/1 Soldiers
const LIB = Array.from({ length: 8 }, () => 'Plains');

const jolene = singleFaceCard({
  name: JOLENE,
  manaCost: ['2', 'R', 'G'],
  supertypes: ['legendary'],
  types: ['creature'],
  subtypes: ['Human', 'Warrior'],
  colors: ['R', 'G'],
  colorIdentity: ['R', 'G'],
  power: 2,
  toughness: 2,
  oracleText:
    'Whenever a player attacks one or more of your opponents, that attacking player creates a Treasure token.\nIf you would create one or more Treasure tokens, instead create those tokens plus an additional Treasure token.\nSacrifice five Treasures: Put five +1/+1 counters on Jolene.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'playerAttacksOpponent', oneOrMore: true },
      effect: {
        kind: 'createToken',
        token: { kind: 'preset', preset: 'Treasure' },
        count: 1,
        controller: { kind: 'triggerPlayer' },
      },
    },
    {
      kind: 'replacement',
      replacement: {
        kind: 'tokensInstead',
        what: { subtypes: ['Treasure'], token: true },
        mode: 'plus',
        token: { kind: 'preset', preset: 'Treasure' },
      },
    },
    {
      kind: 'activated',
      cost: [{ kind: 'sacrifice', what: { subtypes: ['Treasure'] }, count: 5 }],
      effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count: 5 },
    },
  ],
});

const treasures = (g: ScenarioGame, seat: number): number =>
  g.state.battlefield.filter((id) => {
    const o = g.state.objects[id];
    return o?.token?.characteristics.subtypes.includes('Treasure') && o.controller === seat;
  }).length;

/** Four seats: seat 0 has Jolene; `active` attacks with Bears (and Hawk) at the `targets` (a seat, or the walker of seat 1). */
function attack(active: 0 | 1 | 2 | 3, targets: readonly (0 | 1 | 2 | 3 | 'walker')[]) {
  const b = scenario({ seats: 4 }).define(jolene);
  for (const s of [0, 1, 2, 3] as const) {
    b.seat(s).library(...LIB);
    if (s === 0) b.battlefield(JOLENE);
    if (s === active) b.battlefield(BEARS, ...(targets.length > 1 ? [HAWK] : []));
    if (s === 1) b.battlefield(WALKER);
  }
  const g = b.at('precombatMain', { active }).build();
  g.advanceTo('declareAttackers', { attack: false });
  const attackers = [BEARS, HAWK] as const;
  g.act(active).declareAttackers(
    targets.map((t, i) => ({
      attacker: attackers[i] ?? BEARS,
      target: t === 'walker' ? WALKER : { player: t },
    })),
  );
  return g;
}

describe('the card is valid', () => {
  test('validateCard accepts the AST', () => {
    expect(validateCard(jolene)).toEqual([]);
  });
});

describe('"Whenever a player attacks one or more of your opponents, that attacking player creates a Treasure token"', () => {
  test("Jolene's controller attacks an opponent: it triggers and they get two Treasures (their own replacement, CR 614.1a)", () => {
    const g = attack(0, [1]);
    g.expect.stack([`${JOLENE} (ability)`]);
    g.passAll();
    expect(treasures(g, 0)).toBe(2);
    for (const s of [1, 2, 3]) expect(treasures(g, s)).toBe(0);
    g.expect.invariants();
  });

  test("an opponent attacks Jolene's controller: nothing triggers (the controller is not one of their own opponents)", () => {
    const g = attack(2, [0]);
    g.expect.stack([]);
    for (const s of [0, 1, 2, 3]) expect(treasures(g, s)).toBe(0);
  });

  test("an opponent attacks another opponent of Jolene's controller: it triggers and the attacker gets one Treasure (no replacement for them)", () => {
    const g = attack(2, [1]);
    g.expect.stack([`${JOLENE} (ability)`]);
    g.passAll();
    expect(treasures(g, 2)).toBe(1);
    expect(treasures(g, 0)).toBe(0);
    expect(treasures(g, 1)).toBe(0);
    expect(treasures(g, 3)).toBe(0);
    g.expect.invariants();
  });

  test('two creatures at two different opponents: it triggers once for the declaration (CR 603.2c)', () => {
    const g = attack(0, [1, 2]);
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    expect(treasures(g, 0)).toBe(2);
  });

  test('two creatures at the same opponent: it triggers once', () => {
    const g = attack(0, [1, 1]);
    expect(g.state.stack).toHaveLength(1);
  });

  test("an opponent attacks Jolene's controller with one creature and another opponent with another: it triggers once (the second is an opponent)", () => {
    const g = attack(2, [0, 1]);
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    expect(treasures(g, 2)).toBe(1);
  });

  test("an attack on an opponent's planeswalker is no attack on the opponent: nothing triggers (CR 508.6)", () => {
    const g = attack(0, ['walker']);
    g.expect.stack([]);
    expect(treasures(g, 0)).toBe(0);
  });

  test('a creature at the planeswalker and one at an opponent: it triggers once', () => {
    const g = attack(0, ['walker', 2]);
    expect(g.state.stack).toHaveLength(1);
  });
});

describe('"If you would create one or more Treasure tokens, instead create those tokens plus an additional Treasure token"', () => {
  const game = (active: 0 | 1, hand: string) => {
    const g = scenario({ seats: 3 })
      .define(jolene)
      .seat(0)
      .battlefield(JOLENE)
      .library(...LIB)
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .seat(active)
      .hand(hand)
      .battlefield('Mountain', 'Mountain', 'Plains', 'Plains')
      .at('precombatMain', { active })
      .build();
    g.act(active).cast(hand, { pay: true });
    g.passAll();
    return g;
  };

  test('two Treasures made by my spell become three (one more for the whole creation, CR 614.5)', () => {
    const g = game(0, PAIR);
    expect(treasures(g, 0)).toBe(3);
  });

  test("an opponent's Treasures are not replaced: Jolene's controller is the player who would create", () => {
    const g = game(1, PAIR);
    expect(treasures(g, 1)).toBe(2);
    expect(treasures(g, 0)).toBe(0);
  });

  test('tokens that are not Treasures are not replaced', () => {
    const g = game(0, MUSTER);
    expect(treasures(g, 0)).toBe(0);
    const soldiers = g.state.battlefield.filter(
      (id) => g.state.objects[id]?.token?.characteristics.name === 'Soldier',
    );
    expect(soldiers).toHaveLength(2);
  });
});

describe('"Sacrifice five Treasures: Put five +1/+1 counters on Jolene"', () => {
  test('with six Treasures, sacrificing five leaves one and puts five counters on her', () => {
    const g = scenario({ seats: 3 })
      .define(jolene)
      .seat(0)
      .battlefield(JOLENE, 'Mountain', 'Mountain', 'Plains', 'Plains')
      .hand(`${PAIR}`, `${PAIR}`)
      .library(...LIB)
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .build();
    g.act(0).cast({ name: PAIR, nth: 0 }, { pay: true });
    g.passAll();
    expect(treasures(g, 0)).toBe(3);
    g.act(0).cast(PAIR, { pay: true });
    g.passAll();
    expect(treasures(g, 0)).toBe(6);
    g.act(0).activate(JOLENE, { pay: true });
    expect(g.state.pending).toMatchObject({ kind: 'choosePermanent', min: 5, max: 5 });
    const pending = g.state.pending;
    if (pending?.kind !== 'choosePermanent') throw new Error('no choice');
    const legal = pending.legal;
    expect(legal).toHaveLength(6);
    g.act(0).choose({ kind: 'choosePermanents', objects: legal.slice(0, 5) });
    g.passAll();
    expect(treasures(g, 0)).toBe(1);
    g.expect.counters(JOLENE, { '+1/+1': 5 });
    g.expect.invariants();
  });

  test('with four Treasures the ability cannot be activated', () => {
    const g = scenario({ seats: 3 })
      .define(jolene)
      .seat(0)
      .battlefield(JOLENE, 'Mountain', 'Mountain')
      .hand(PAIR)
      .library(...LIB)
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .build();
    g.act(0).cast(PAIR, { pay: true });
    g.passAll();
    expect(treasures(g, 0)).toBe(3);
    expect(g.act(0).try.activate(JOLENE).ok).toBe(false);
  });
});
