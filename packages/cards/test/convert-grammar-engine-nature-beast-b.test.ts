// Nature of the Beast deck (issue 240), group B. Every card here is SYNTHETIC: its only text is a real line of the deck (the name replaced by ~), run through `applyAction` with the
// scenario DSL. The tests hold with more opponents: the ones with 3 seats say so.
import { getView } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILL = Array.from({ length: 8 }, () => 'Plains');
const BEARS = 'Grizzly Bears';

describe('"Look at the top five cards of your library. You may put a creature card with power 5 or greater from among them onto the battlefield. Put the rest on the bottom of your library in any order." (CR 401.4, 208.1)', () => {
  const mayael = parsed(
    'SYNTHETIC Anima Seer',
    'Legendary Creature — Elf Shaman',
    '{3}{R}{G}{W}, {T}: Look at the top five cards of your library. You may put a creature card with power 5 or greater from among them onto the battlefield. Put the rest on the bottom of your library in any order.',
    { manaCost: '{R}{G}{W}', power: '2', toughness: '3', colors: ['R', 'G', 'W'] },
  );
  const big = parsed('SYNTHETIC Big Beast', 'Creature — Beast', 'Trample', {
    manaCost: '{6}',
    power: '5',
    toughness: '5',
    colors: ['G'],
  });

  test('reads as a look that takes a creature card with power 5 or more onto the battlefield, the rest in a chosen order', () => {
    expect(JSON.stringify(mayael.faces[0]?.abilities)).toContain(
      JSON.stringify({
        kind: 'lookAtTop',
        count: 5,
        take: {
          filter: { types: ['creature'], power: { cmp: 'atLeast', value: 5 } },
          max: 1,
          to: 'battlefield',
        },
        rest: 'bottomChosen',
      }).slice(0, -1),
    );
  });

  test('only the creature card with power 5 may be put onto the battlefield; the four others go to the bottom in the order chosen', () => {
    const b = scenario()
      .define(mayael)
      .define(big)
      .seat(0)
      .battlefield(mayael.name, 'Mountain', 'Forest', 'Plains', 'Plains', 'Plains', 'Plains');
    for (const [i, name] of [
      'Serra Angel',
      big.name,
      'Grizzly Bears',
      'Island',
      'Forest',
    ].entries()) {
      b.library(name, { label: `t${i}` });
    }
    const g = b
      .library(...FILL)
      .seat(1)
      .library(...FILL)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(mayael.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseCards');
    expect(d?.kind === 'chooseCards' && d.legal).toEqual([g.id('t1')]);
    g.act(0).chooseCards('t1');
    g.expect.zone(big.name, 'battlefield', { seat: 0 });
    g.expect.pending('arrangeCards', 0);
    g.act(0).arrange({ top: [], other: ['t4', 't3', 't2', 't0'] });
    expect(g.state.seats[0]?.library.slice(-4)).toEqual(
      ['t4', 't3', 't2', 't0'].map((l) => g.id(l)),
    );
    g.expect.invariants();
  });
});

describe('"At the beginning of your end step, target opponent chosen at random gains control of ~." (CR 115.1, 603.3d, 613.1b)', () => {
  const hunt = parsed(
    'SYNTHETIC Hunted Hex',
    'Enchantment',
    "Players can't gain life.\nAt the beginning of your upkeep, ~ deals 4 damage to you.\nAt the beginning of your end step, target opponent chosen at random gains control of ~.",
    { manaCost: '{4}{R}', colors: ['R'] },
  );
  const controller = (g: ScenarioGame): number =>
    getView(g.state, 0).battlefield.find((o) => o.id === g.id(hunt.name))?.controller ?? -1;

  test('reads as a random opponent target, chosen by nobody', () => {
    const ability = hunt.faces[0]?.abilities[2];
    expect(ability?.kind === 'triggered' && ability.targets).toEqual([
      { id: 't1', what: { kind: 'player', filter: 'opponent' }, random: true },
    ]);
  });

  test('at 4 seats it goes to one of the opponents, never to its controller, and then on to an opponent of the new controller', () => {
    const seen = new Set<number>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      let b = scenario({ seats: 4 })
        .seed(seed)
        .define(hunt)
        .seat(0)
        .battlefield(hunt.name)
        .library(...FILL);
      for (const s of [1, 2, 3] as const) b = b.seat(s).library(...FILL);
      const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
      g.advanceTo('end');
      g.passAll();
      const first = controller(g);
      expect(first).not.toBe(0);
      seen.add(first);
      // On the new controller's turn: 4 damage at their upkeep, and at their end step it goes to one of their opponents.
      g.advanceTo('end', { turn: 'next' });
      while (g.state.turn.activeSeat !== first) g.advanceTo('end', { turn: 'next' });
      expect(g.state.seats[first]?.life).toBe(36);
      g.passAll();
      expect(controller(g)).not.toBe(first);
      g.expect.invariants();
    }
    // The seeded draw is not always the same opponent.
    expect(seen.size).toBeGreaterThan(1);
  });

  test('players cannot gain life', () => {
    const lifelink = 'SYNTHETIC Double Strike Lifelink 3/3';
    const g = scenario()
      .define(hunt)
      .seat(0)
      .battlefield(hunt.name, lifelink)
      .seat(1)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([lifelink], { player: 1 });
    g.advanceTo('end');
    expect(g.state.seats[1]?.life).toBe(34);
    expect(g.state.seats[0]?.life).toBe(40);
  });
});

describe('Marath: "{X}, Remove X +1/+1 counters from ~: Choose one — ... X can\'t be 0." in every mode (CR 107.3a, 602.2b, 700.2a)', () => {
  const marath = parsed(
    'SYNTHETIC Will of the Wilds',
    'Legendary Creature — Elemental Beast',
    "~ enters with a number of +1/+1 counters on it equal to the amount of mana spent to cast it.\n{X}, Remove X +1/+1 counters from ~: Choose one —\n• Put X +1/+1 counters on target creature. X can't be 0.\n• ~ deals X damage to any target. X can't be 0.\n• Create an X/X green Elemental creature token. X can't be 0.",
    { manaCost: '{R}{G}{W}', power: '0', toughness: '0', colors: ['R', 'G', 'W'] },
  );
  const build = (seats: 2 | 3 = 2) => {
    let b = scenario({ seats })
      .define(marath)
      .seat(0)
      .hand(marath.name)
      .battlefield('Mountain', 'Forest', 'Plains', 'Forest', 'Forest', 'Forest');
    for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2).battlefield(BEARS);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(marath.name, { pay: true });
    g.passAll();
    return g;
  };

  test('it enters with one counter for each mana spent to cast it', () => {
    const g = build();
    g.expect.counters(marath.name, { '+1/+1': 3 });
    g.expect.pt(marath.name, 3, 3);
  });

  test('the ability is X at least 1 in every mode: the ability reads xNotZero, and each mode is its own text', () => {
    const ability = marath.faces[0]?.abilities[1];
    expect(ability?.kind === 'activated' && ability.xNotZero).toBe(true);
    expect(ability?.kind === 'activated' && ability.modes?.map((m) => m.text)).toEqual([
      'Put X +1/+1 counters on target creature.',
      `${marath.name} deals X damage to any target.`,
      'Create an X/X green Elemental creature token.',
    ]);
  });

  test('X = 2: two counters come off and 2 damage is dealt; X = 0 is not offered', () => {
    const g = build(3);
    expect(() =>
      build(3)
        .act(0)
        .activate(marath.name, {
          modes: [1],
          x: 0,
          targets: [{ name: BEARS, seat: 2 }],
          pay: true,
        }),
    ).toThrow();
    g.act(0).activate(marath.name, {
      modes: [1],
      x: 2,
      targets: [{ name: BEARS, seat: 2 }],
      pay: true,
    });
    g.passAll();
    g.expect.counters(marath.name, { '+1/+1': 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
  });

  test('X = 1 makes a 1/1 Elemental', () => {
    const g = build();
    g.act(0).activate(marath.name, { modes: [2], x: 1, pay: true });
    g.passAll();
    g.expect.counters(marath.name, { '+1/+1': 2 });
    g.expect.pt('Elemental', 1, 1);
  });
});
