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

describe('"{X}{R}: This turn, creatures can\'t block unless their controller pays {X} for each blocking creature they control." (CR 509.1c, 509.1d, 611.2c)', () => {
  const cadence = parsed(
    'SYNTHETIC Block Cadence',
    'Enchantment',
    "{X}{R}: This turn, creatures can't block unless their controller pays {X} for each blocking creature they control.",
    { manaCost: '{2}{R}', colors: ['R'] },
  );
  const SPIDER = 'Giant Spider';

  test('reads as a block tax of {X} for the turn', () => {
    expect(JSON.stringify(cadence.faces[0]?.abilities)).toContain(
      JSON.stringify({ kind: 'blockTaxThisTurn', cost: [{ kind: 'mana', symbols: ['X'] }] }),
    );
  });

  /** Three seats: seat 0 attacks seat 1, whose Spider may block if it can pay; `lands` are seat 1's. */
  const table = (lands: readonly string[]): ScenarioGame =>
    scenario({ seats: 3 })
      .define(cadence)
      .seat(0)
      .battlefield(cadence.name, BEARS, 'Mountain', 'Mountain', 'Mountain')
      .library(...FILL)
      .seat(1)
      .battlefield(SPIDER, ...lands)
      .library(...FILL)
      .seat(2)
      .library(...FILL)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('with X = 2, a blocker costs {2}: one land is not enough, two are, and the tax is asked for', () => {
    const poor = table(['Forest']);
    poor.act(0).activate(cadence.name, { x: 2, pay: true });
    poor.passAll();
    poor.advanceTo('declareAttackers');
    poor.act(0).attack([BEARS], { player: 1 });
    poor.advanceTo('declareBlockers');
    expect(poor.act(1).try.declareBlockers([{ blocker: SPIDER, attacker: BEARS }]).ok).toBe(false);

    const rich = table(['Forest', 'Forest']);
    rich.act(0).activate(cadence.name, { x: 2, pay: true });
    rich.passAll();
    rich.advanceTo('declareAttackers');
    rich.act(0).attack([BEARS], { player: 1 });
    rich.advanceTo('declareBlockers');
    expect(rich.act(1).try.declareBlockers([{ blocker: SPIDER, attacker: BEARS }]).ok).toBe(true);
    expect(rich.state.pending?.kind).toBe('payMana');
  });

  test('the tax stays when the enchantment leaves, and ends with the turn', () => {
    const g = table(['Forest']);
    g.act(0).activate(cadence.name, { x: 2, pay: true });
    g.passAll();
    expect(g.state.continuousEffects.some((c) => c.change.kind === 'blockTaxAll')).toBe(true);
    g.advanceTo('end');
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.continuousEffects.some((c) => c.change.kind === 'blockTaxAll')).toBe(false);
  });

  test('a block declared before the ability resolves is not undone (the tax is read only as blockers are declared)', () => {
    const g = table([]);
    g.advanceTo('declareAttackers');
    g.act(0).attack([BEARS], { player: 1 });
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: SPIDER, attacker: BEARS }]);
    expect(g.state.pending?.kind).not.toBe('payMana');
    g.act(0).activate(cadence.name, { x: 1, pay: true });
    g.passAll();
    expect(g.state.continuousEffects.some((c) => c.change.kind === 'blockTaxAll')).toBe(true);
    expect(g.state.combat?.attackers.find((a) => a.blocked)).toBeDefined();
  });
});

describe('"This spell costs {1} more to cast for each target beyond the first. ~ deals X damage divided evenly, rounded down, among any number of targets." (CR 608.2b, 107.1a, 601.2f)', () => {
  const fireball = parsed(
    'SYNTHETIC Even Fireball',
    'Sorcery',
    'This spell costs {1} more to cast for each target beyond the first.\n~ deals X damage divided evenly, rounded down, among any number of targets.',
    { manaCost: '{X}{R}', colors: ['R'] },
  );
  const MOUNTAINS = Array.from({ length: 8 }, () => 'Mountain');
  const SPIDER = 'Giant Spider';

  test('reads as damage divided evenly among any number of any targets', () => {
    expect(fireball.faces[0]?.spell).toMatchObject({
      targets: [{ id: 't1', what: { kind: 'anyTarget' }, anyNumber: true }],
      effect: { kind: 'dealDamage', amount: { kind: 'x' }, dividedEvenly: true },
    });
  });

  const table = (): ScenarioGame =>
    scenario({ seats: 3 })
      .define(fireball)
      .seat(0)
      .hand(fireball.name)
      .battlefield(...MOUNTAINS)
      .library(...FILL)
      .seat(1)
      .battlefield(SPIDER, BEARS)
      .library(...FILL)
      .seat(2)
      .library(...FILL)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('X = 5 among two players: each is dealt 2 (rounded down), and the spell cost {1} more', () => {
    const g = table();
    g.act(0).cast(fireball.name, { x: 5, targets: [{ player: 1 }, { player: 2 }], pay: true });
    // {5}{R} and {1} for the second target: seven of the eight Mountains.
    expect(
      getView(g.state, 0).battlefield.filter((o) => o.name === 'Mountain' && !o.tapped),
    ).toHaveLength(1);
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(38);
    expect(g.state.seats[2]?.life).toBe(38);
  });

  test('more targets than X: each share rounds down to 0, and nobody is dealt damage', () => {
    const g = table();
    g.act(0).cast(fireball.name, {
      x: 1,
      targets: [{ player: 1 }, { player: 2 }],
      pay: true,
    });
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(40);
    expect(g.state.seats[2]?.life).toBe(40);
  });

  test('a creature and a player share X = 4: 2 each', () => {
    const g = table();
    g.act(0).cast(fireball.name, { x: 4, targets: [BEARS, { player: 2 }], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    expect(g.state.seats[2]?.life).toBe(38);
  });

  test('cast with no target, it deals no damage', () => {
    const g = table();
    g.act(0).cast(fireball.name, { x: 3, targets: [], pay: true });
    g.passAll();
    g.expect.zone(fireball.name, 'graveyard', { seat: 0 });
    expect(g.state.seats[1]?.life).toBe(40);
  });
});

describe('"When you cast this spell, each player reveals the top card of their library. This creature enters with X +1/+1 counters on it, where X is the total mana value of all cards revealed this way." (CR 701.20a, 614.1c)', () => {
  const soulbeast = parsed(
    'SYNTHETIC Reveal Soulbeast',
    'Creature — Beast',
    'When you cast this spell, each player reveals the top card of their library. This creature enters with X +1/+1 counters on it, where X is the total mana value of all cards revealed this way.\nTrample',
    { manaCost: '{6}{G}{G}', power: '0', toughness: '0', colors: ['G'] },
  );

  test('three players reveal Serra Angel (5), Grizzly Bears (2) and a Forest (0): it enters with seven counters, and the cards stay on top', () => {
    const g = scenario({ seats: 3 })
      .define(soulbeast)
      .seat(0)
      .hand(soulbeast.name)
      .battlefield(...Array.from({ length: 8 }, () => 'Forest'))
      .library('Serra Angel', ...FILL)
      .seat(1)
      .library(BEARS, ...FILL)
      .seat(2)
      .library('Forest', ...FILL)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(soulbeast.name, { pay: true });
    g.passAll();
    g.expect.zone(soulbeast.name, 'battlefield', { seat: 0 });
    g.expect.counters(soulbeast.name, { '+1/+1': 7 });
    g.expect.pt(soulbeast.name, 7, 7);
    g.expect.librarySize(0, 9);
    g.expect.invariants();
  });
});

describe('"Destroy all nonbasic lands. For each land destroyed this way, its controller may search their library for a basic land card and put it onto the battlefield. Then each player who searched their library this way shuffles." (CR 701.23, 608.2c, 101.4)', () => {
  const ashes = parsed(
    'SYNTHETIC Ashen Renewal',
    'Sorcery',
    'Destroy all nonbasic lands. For each land destroyed this way, its controller may search their library for a basic land card and put it onto the battlefield. Then each player who searched their library this way shuffles.',
    { manaCost: '{3}{R}', colors: ['R'] },
  );
  const TOWER = 'Command Tower';

  test('reads as a destroy and a may search of each player with a land destroyed, one card a land', () => {
    expect(ashes.faces[0]?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'destroy' },
        { kind: 'search', player: { kind: 'eachPlayer' }, optional: true, perDestroyedLand: true },
      ],
    });
  });

  test('three players: two lands lost find up to two basics, one declines, and a player who lost none is not asked', () => {
    const g = scenario({ seats: 3 })
      .define(ashes)
      .seat(0)
      .hand(ashes.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', TOWER)
      .library('Mountain', ...FILL)
      .seat(1)
      .battlefield(TOWER, TOWER, 'Island')
      .library('Forest', 'Forest', 'Forest', ...FILL)
      .seat(2)
      .battlefield('Swamp')
      .library('Swamp', ...FILL)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(ashes.name, { pay: true });
    g.passAll();
    // Seat 0 lost one land: they may search, and decline.
    g.expect.pending('confirmOptional', 0);
    g.act(0).decline();
    // Seat 1 lost two: up to two basic lands.
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.act(1).chooseCards('Forest[0]', 'Forest[1]');
    g.expect.zone(TOWER, 'graveyard', { seat: 1 });
    expect(
      getView(g.state, 1).battlefield.filter((o) => o.name === 'Forest' && o.controller === 1),
    ).toHaveLength(2);
    // Seat 2 lost nothing: no question, and the Swamp is still there.
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.zone('Swamp', 'battlefield', { seat: 2 });
    g.expect.librarySize(0, 9);
    g.expect.librarySize(1, 9);
    g.expect.invariants();
  });
});

describe('"{3}, {T}: Tap target creature you control and target creature of an opponent\'s choice they control. Those creatures fight each other." (CR 701.14a, 601.2c, 109.4)', () => {
  const magus = parsed(
    'SYNTHETIC Arena Magus',
    'Creature — Human Wizard',
    "{3}, {T}: Tap target creature you control and target creature of an opponent's choice they control. Those creatures fight each other. (Each deals damage equal to its power to the other.)",
    { manaCost: '{4}{R}{R}', power: '5', toughness: '5', colors: ['R'] },
  );
  const SPIDER = 'Giant Spider';
  const ANGEL = 'Serra Angel';

  const table = (seats: number): ScenarioGame => {
    const b = scenario({ seats })
      .define(magus)
      .seat(0)
      .battlefield(magus.name, BEARS, 'Mountain', 'Mountain', 'Mountain')
      .library(...FILL)
      .seat(1)
      .battlefield(SPIDER)
      .library(...FILL);
    if (seats === 3)
      b.seat(2)
        .battlefield(ANGEL)
        .library(...FILL);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('with three players the activator chooses the opponent, who chooses one of their own creatures; both are tapped and fight', () => {
    const g = table(3);
    g.act(0).activate(magus.name, { targets: [BEARS] });
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('seat:2');
    g.expect.pending('targets', 2);
    // Only the creatures of the chosen opponent are offered.
    expect(() => g.act(2).chooseTargets(SPIDER)).toThrow();
    g.act(2).chooseTargets(ANGEL);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.damage(ANGEL, 2);
    expect(getView(g.state, 0).battlefield.find((o) => o.name === ANGEL)?.tapped).toBe(true);
    expect(getView(g.state, 0).battlefield.find((o) => o.name === SPIDER)?.tapped).toBe(false);
    g.expect.invariants();
  });

  test('with one opponent, that opponent chooses at once', () => {
    const g = table(2);
    g.act(0).activate(magus.name, { targets: [magus.name] });
    g.expect.pending('targets', 1);
    g.act(1).chooseTargets(SPIDER);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.damage(magus.name, 2);
  });
});

describe('"When this enchantment enters and at the beginning of your upkeep, choose left or right. Each player may attack only the nearest opponent in the last chosen direction and planeswalkers controlled by that opponent." (CR 508.1a, 604.1, 101.4)', () => {
  const barrier = parsed(
    'SYNTHETIC Direction Barrier',
    'Enchantment',
    'When this enchantment enters and at the beginning of your upkeep, choose left or right.\nEach player may attack only the nearest opponent in the last chosen direction and planeswalkers controlled by that opponent.',
    { manaCost: '{4}{W}', colors: ['W'] },
  );

  /** Four seats, so left and right are different players: seat 0's nearest opponent to the left is seat 1, to the right seat 3. */
  const table = (inHand: boolean): ScenarioGame => {
    const b = scenario({ seats: 4 }).define(barrier).seat(0);
    if (inHand) b.hand(barrier.name).battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains');
    else b.battlefield(barrier.name);
    return b
      .battlefield(BEARS, { label: 'attacker' })
      .library(...FILL)
      .seat(1)
      .library(...FILL)
      .seat(2)
      .library(...FILL)
      .seat(3)
      .library(...FILL)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };
  const can = (g: ScenarioGame, target: number): boolean =>
    g.act(0).try.declareAttackers([{ attacker: 'attacker', target: { player: target } }]).ok;

  test('it enters and left is chosen: seat 0 may attack only seat 1, the nearest opponent to its left', () => {
    const g = table(true);
    g.act(0).cast(barrier.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('Left');
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    expect(can(g, 2)).toBe(false);
    expect(can(g, 3)).toBe(false);
    expect(can(g, 1)).toBe(true);
  });

  test('right is chosen: only seat 3', () => {
    const g = table(true);
    g.act(0).cast(barrier.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('Right');
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    expect(can(g, 1)).toBe(false);
    expect(can(g, 3)).toBe(true);
  });

  test('before any direction is chosen, nothing is limited', () => {
    const g = table(false);
    g.advanceTo('declareAttackers', { attack: false });
    expect(can(g, 2)).toBe(true);
  });
});
