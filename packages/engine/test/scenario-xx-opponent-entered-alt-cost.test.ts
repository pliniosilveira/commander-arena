// "If an opponent had two or more creatures enter the battlefield under their control this turn, you may pay {U} rather than pay this spell's mana cost" (Whiplash Trap, Arcane Maelstrom
// deck, group 5): the alternative cost `payMana` with the condition `enteredThisTurn` read for ONE opponent at a time (`perOpponent`): the creatures of the opponents are not added together.
// Pins: CR 118.9 (an alternative cost, chosen as the spell is cast), CR 601.2b (the cost is chosen and the condition read as the spell is cast), CR 601.2f (the total cost), CR 400.7 and
// 110.2 (a permanent that left still entered, under the player who controlled it as it entered), CR 102.2 (every other player is an opponent in a multiplayer game), CR 800.4a (a player
// who left the game is no longer an opponent), CR 202.3 (the mana value is that of the mana cost, whatever is paid).
// The cards are SYNTHETIC; defined here. Rulings of the Trap (2009-10-01, Scryfall, unverified against the CR text): the alternative cost may be ignored even when its condition is met, and
// casting it for the alternative cost does not change its mana cost or mana value.
import { describe, expect, test } from 'vitest';
import { type AlternativeCost, type Condition, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const TRAP = 'SYNTHETIC Trap Spell';
const IMP = 'SYNTHETIC Flash Imp'; // {1} creature with flash: it can enter on any player's turn

const imp = singleFaceCard({
  name: IMP,
  manaCost: ['1'],
  types: ['creature'],
  subtypes: ['Imp'],
  colors: [],
  colorIdentity: [],
  power: 1,
  toughness: 1,
  oracleText: 'Flash',
  abilities: [{ kind: 'keyword', keyword: { kind: 'flash' } }],
});

/** The condition of the Trap; a field set to `undefined` in `extra` is left out. */
const entered = (extra: Record<string, unknown> = {}): Condition => {
  const condition: Record<string, unknown> = {
    kind: 'enteredThisTurn',
    count: 2,
    types: ['creature'],
    opponent: true,
    perOpponent: true,
    ...extra,
  };
  for (const key of Object.keys(condition)) if (condition[key] === undefined) delete condition[key];
  return condition as Condition;
};

const alt = (condition: Condition): AlternativeCost => ({
  kind: 'payMana',
  cost: [{ kind: 'mana', symbols: ['U'] }],
  condition,
});

const trap = (condition: Condition = entered()) =>
  singleFaceCard({
    name: TRAP,
    manaCost: ['3', 'U', 'U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      "If an opponent had two or more creatures enter the battlefield under their control this turn, you may pay {U} rather than pay this spell's mana cost. Each opponent loses 3 life.",
    alternativeCosts: [alt(condition)],
    spell: { effect: { kind: 'loseLife', player: { kind: 'eachOpponent' }, amount: 3 } },
  });

/**
 * Seat 0 is the active player and holds the Trap with one Island. `entries[s]` is the number of flash Imps seat `s` casts this turn: the seats cast in turn order from seat 1 (each passes
 * the priority on after its casts), then everything resolves and seat 0 has the priority.
 */
const board = (seats: 2 | 3 | 4, entries: readonly number[]): ScenarioGame => {
  let b = scenario({ seats }).define(trap()).define(imp).seat(0).hand(TRAP).battlefield('Island');
  for (let s = 1; s < seats; s += 1) {
    const mine = entries[s] ?? 0;
    b = b.seat(s as 1 | 2 | 3);
    if (mine > 0)
      b = b.hand(...Array.from({ length: mine }, () => IMP)).battlefield('Plains', { count: mine });
  }
  const g = b.at('precombatMain', { active: 0, priority: 1 }).build();
  for (let s = 1; s < seats; s += 1) {
    for (let i = 0; i < (entries[s] ?? 0); i += 1)
      g.act(s as 1 | 2 | 3).cast(`${IMP}[0]`, { pay: true });
    if (s < seats - 1) g.act(s as 1 | 2 | 3).pass();
  }
  g.passAll();
  return g;
};

describe('the cost is only offered when ONE opponent had enough creatures enter (CR 118.9, 601.2b)', () => {
  test('one opponent with two creatures: the Trap is cast for {U}', () => {
    const g = scenario({ seats: 3 })
      .define(trap())
      .define(imp)
      .seat(0)
      .hand(TRAP)
      .battlefield('Island')
      .seat(1)
      .hand(IMP, IMP)
      .battlefield('Plains', 'Plains')
      .seat(2)
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).cast(`${IMP}[0]`, { pay: true });
    g.act(1).cast(IMP, { pay: true });
    g.passAll();
    g.act(0).cast(TRAP, { alternative: 'payMana', pay: true });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.life(2, 37);
    g.expect.zone(TRAP, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('two opponents with one creature each: the entries are not added together', () => {
    const g = scenario({ seats: 3 })
      .define(trap())
      .define(imp)
      .seat(0)
      .hand(TRAP)
      .battlefield('Island')
      .seat(1)
      .hand(IMP)
      .battlefield('Plains')
      .seat(2)
      .hand(IMP)
      .battlefield('Plains')
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).cast(IMP, { pay: true });
    g.act(1).pass();
    g.act(2).cast(IMP, { pay: true });
    g.passAll();
    expect(g.find({ name: IMP, zone: 'battlefield' })).toHaveLength(2);
    expect(g.act(0).try.cast(TRAP, { alternative: 'payMana' }).ok).toBe(false);
    g.expect.life(1, 40);
  });

  test('without the creatures the alternative cost is not offered', () => {
    const g = scenario({ seats: 3 })
      .define(trap())
      .define(imp)
      .seat(0)
      .hand(TRAP)
      .battlefield('Island')
      .seat(1)
      .seat(2)
      .at('precombatMain', { active: 0 })
      .build();
    expect(g.act(0).try.cast(TRAP, { alternative: 'payMana' }).ok).toBe(false);
    g.expect.illegal(0, { cast: TRAP });
  });

  test('the creatures of the caster do not count, however many', () => {
    const g = scenario({ seats: 3 })
      .define(trap())
      .define(imp)
      .seat(0)
      .hand(TRAP, IMP, IMP)
      .battlefield('Island', 'Plains', 'Plains')
      .seat(1)
      .seat(2)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(`${IMP}[0]`, { pay: true });
    g.passAll();
    g.act(0).cast(IMP, { pay: true });
    g.passAll();
    expect(g.act(0).try.cast(TRAP, { alternative: 'payMana' }).ok).toBe(false);
  });

  describe('an opponent who left the game no longer counts (CR 102.2, 800.4a)', () => {
    // Policy, as for "an opponent was dealt damage" (issue 498): a player who has left the game is no longer an opponent, so what entered under their control does not count.
    const afterEntries = (concede: boolean) => {
      const g = scenario({ seats: 3 })
        .define(trap())
        .define(imp)
        .seat(0)
        .hand(TRAP)
        .battlefield('Island')
        .seat(1)
        .hand(IMP, IMP)
        .battlefield('Plains', 'Plains')
        .seat(2)
        .at('precombatMain', { active: 0, priority: 1 })
        .build();
      g.act(1).cast(`${IMP}[0]`, { pay: true });
      g.act(1).cast(IMP, { pay: true });
      g.passAll();
      g.act(0).pass();
      if (concede) {
        g.act(1).concede();
        expect(g.state.seats[1]?.hasLost).toBe(true);
      } else {
        g.act(1).pass();
      }
      g.act(2).pass(); // the step ends; the turn goes on in the next step with seat 0 holding the priority
      expect(g.state.pending?.seat).toBe(0);
      return g;
    };

    test('the opponent still in the game: the alternative cost is offered', () => {
      const g = afterEntries(false);
      expect(g.act(0).try.cast(TRAP, { alternative: 'payMana' }).ok).toBe(true);
    });

    test('the opponent who conceded: it is not', () => {
      const g = afterEntries(true);
      expect(g.act(0).try.cast(TRAP, { alternative: 'payMana' }).ok).toBe(false);
    });
  });
});

describe('without perOpponent the opponents are counted together (Lictor: "under an opponent\'s control")', () => {
  test('two opponents with one creature each reach two', () => {
    const g = scenario({ seats: 3 })
      .define(trap(entered({ perOpponent: undefined })))
      .define(imp)
      .seat(0)
      .hand(TRAP)
      .battlefield('Island')
      .seat(1)
      .hand(IMP)
      .battlefield('Plains')
      .seat(2)
      .hand(IMP)
      .battlefield('Plains')
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).cast(IMP, { pay: true });
    g.act(1).pass();
    g.act(2).cast(IMP, { pay: true });
    g.passAll();
    expect(g.act(0).try.cast(TRAP, { alternative: 'payMana' }).ok).toBe(true);
  });
});

describe('the alternative cost is optional and changes nothing but the cost (rulings, CR 118.9, 202.3)', () => {
  const twoImps = () => {
    const g = scenario({ seats: 3 })
      .define(trap())
      .define(imp)
      .seat(0)
      .hand(TRAP)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island')
      .seat(1)
      .hand(IMP, IMP)
      .battlefield('Plains', 'Plains')
      .seat(2)
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).cast(`${IMP}[0]`, { pay: true });
    g.act(1).cast(IMP, { pay: true });
    g.passAll();
    return g;
  };

  test('with the condition met the ordinary cost can still be paid: five Islands, {3}{U}{U}', () => {
    const g = twoImps();
    g.act(0).cast(TRAP, { pay: true });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.life(2, 37);
    expect(g.find({ name: 'Island', zone: 'battlefield' }).every((o) => o.tapped)).toBe(true);
  });

  test('the alternative cost taps one Island only', () => {
    const g = twoImps();
    g.act(0).cast(TRAP, { alternative: 'payMana', pay: true });
    expect(g.find({ name: 'Island', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(1);
  });

  test('the spell on the stack has the mana cost {3}{U}{U}, so its mana value is 5 and not 1 (CR 202.3)', () => {
    const g = twoImps();
    g.act(0).cast(TRAP, { alternative: 'payMana', pay: true });
    const onStack = g.view(0).stack.find((o) => o.name === TRAP);
    expect(onStack?.manaCost).toEqual(['3', 'U', 'U']);
    expect(onStack?.alternative).toBe('payMana');
  });
});

describe('the condition is valid only in the right shape', () => {
  const messages = (condition: Condition) =>
    validateCard(trap(condition))
      .map((i) => i.message)
      .join('|');

  test('a well-formed one is valid', () => {
    expect(validateCard(trap())).toEqual([]);
  });

  test('perOpponent needs opponent', () => {
    expect(messages(entered({ opponent: undefined }))).toContain('perOpponent');
  });

  test('perOpponent is true when present', () => {
    expect(messages(entered({ perOpponent: false }))).toContain('perOpponent');
  });

  test('opponent and other cannot be said together', () => {
    expect(messages(entered({ other: true }))).toContain('other');
  });
});

describe('four seats: the same reading', () => {
  test('one opponent with two entries, the others with none', () => {
    const g = board(4, [0, 0, 0, 2]);
    expect(g.act(0).try.cast(TRAP, { alternative: 'payMana' }).ok).toBe(true);
  });

  test('three opponents with one entry each: no opponent reaches two', () => {
    const g = board(4, [0, 1, 1, 1]);
    expect(g.act(0).try.cast(TRAP, { alternative: 'payMana' }).ok).toBe(false);
  });
});
