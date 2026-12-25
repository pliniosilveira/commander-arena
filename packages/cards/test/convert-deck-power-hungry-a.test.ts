// Power Hungry deck, group A: Jar of Eyeballs, Plague Boiler, Vile Requiem, Primal Vigor, Deepfire Elemental, Night Soil. SYNTHETIC cards with the Oracle wording of those, read by
// the grammar and played by the engine. CR 107.3a, 107.3c, 122.1, 404.1, 602.2b, 608.2d, 614.1a, 614.5.
import { applyAction, getLegalActions } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const JAR = parsed(
  'SYNTHETIC Parsed Jar',
  'Artifact',
  'Whenever a creature you control dies, put two eyeball counters on ~.\n{3}, {T}, Remove all eyeball counters from ~: Look at the top X cards of your library, where X is the number of eyeball counters removed this way. Put one of them into your hand and the rest on the bottom of your library in any order.',
  { manaCost: '{3}' },
);
const BOILER = parsed(
  'SYNTHETIC Parsed Boiler',
  'Artifact',
  'At the beginning of your upkeep, put a plague counter on ~.\n{1}{B}{G}: Put a plague counter on ~ or remove a plague counter from it.\nWhen ~ has three or more plague counters on it, sacrifice it. If you do, destroy all nonland permanents.',
  { manaCost: '{3}' },
);
const REQUIEM = parsed(
  'SYNTHETIC Parsed Requiem',
  'Enchantment',
  'At the beginning of your upkeep, you may put a verse counter on ~.\n{1}{B}, Sacrifice ~: Destroy up to X target nonblack creatures, where X is the number of verse counters on ~. They can’t be regenerated.',
  { manaCost: '{2}{B}{B}' },
);
const VIGOR = parsed(
  'SYNTHETIC Parsed Vigor',
  'Enchantment',
  'If one or more tokens would be created, twice that many of those tokens are created instead.\nIf one or more +1/+1 counters would be put on a creature, twice that many +1/+1 counters are put on that creature instead.',
  { manaCost: '{4}{G}' },
);
const ELEMENTAL = parsed(
  'SYNTHETIC Parsed Elemental',
  'Creature — Elemental',
  '{X}{X}{1}: Destroy target artifact or creature with mana value X.',
  { manaCost: '{4}{B}{R}', power: '4', toughness: '4' },
);
const SOIL = parsed(
  'SYNTHETIC Parsed Soil',
  'Enchantment',
  '{1}, Exile two creature cards from a single graveyard: Create a 1/1 green Saproling creature token.',
  { manaCost: '{G}{G}' },
);
const BEAR = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const RELIC = parsed('SYNTHETIC Parsed Relic', 'Artifact', '', { manaCost: '{4}' });
const GROW = parsed('SYNTHETIC Parsed Grow', 'Sorcery', 'Put a +1/+1 counter on target creature.', {
  manaCost: '{G}',
});
const RAISE = parsed(
  'SYNTHETIC Parsed Raise',
  'Sorcery',
  'Create a 1/1 green Saproling creature token.',
  { manaCost: '{G}' },
);
const SLAY = parsed('SYNTHETIC Parsed Slay', 'Sorcery', 'Destroy target creature.', {
  manaCost: '{B}',
});

const DEFINED = [JAR, BOILER, REQUIEM, VIGOR, ELEMENTAL, SOIL, BEAR, RELIC, GROW, RAISE, SLAY];
const LIBRARY = ['Island', 'Forest', 'Plains', 'Swamp', 'Mountain'] as const;

const game = (seats = 2) => {
  let b = scenario({ seats });
  for (const def of DEFINED) b = b.define(def);
  for (let s = 0; s < seats; s += 1) b = b.seat(s as 0).library(...LIBRARY);
  return b;
};

describe('Jar of Eyeballs', () => {
  test('a creature dying puts two counters on it', () => {
    const g = game()
      .seat(0)
      .battlefield(JAR.name)
      .battlefield(BEAR.name)
      .battlefield('Swamp')
      .hand(SLAY.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SLAY.name, { targets: [BEAR.name], pay: true });
    g.passAll();
    g.expect.counters(JAR.name, { eyeball: 2 });
  });

  test('looks at as many cards as counters were removed, one to the hand', () => {
    const g = game()
      .seat(0)
      .battlefield(JAR.name, { counters: { eyeball: 3 } })
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(JAR.name, { pay: true });
    g.expect.counters(JAR.name, {});
    g.passAll();
    g.expect.pending('chooseCards', 0);
    const d = g.state.pending;
    expect(d?.kind === 'chooseCards' ? d.legal.length : 0).toBe(3);
    g.act(0).chooseCards('Forest');
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.zone('Forest', 'hand');
  });

  test('with no counters nothing is looked at', () => {
    const g = game()
      .seat(0)
      .battlefield(JAR.name)
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(JAR.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 0);
  });
});

describe('Plague Boiler', () => {
  const boiler = (counters: number) =>
    game(3)
      .seat(0)
      .battlefield(BOILER.name, { counters: { plague: counters } })
      .battlefield('Swamp', 'Forest', 'Swamp')
      .seat(1)
      .battlefield(BEAR.name)
      .seat(2)
      .battlefield(RELIC.name)
      .at('precombatMain', { active: 0 })
      .build();

  test('with no counter it just gets one: removing cannot be chosen', () => {
    const g = boiler(0);
    g.act(0).activate(BOILER.name, { pay: true });
    g.passAll();
    g.expect.counters(BOILER.name, { plague: 1 });
  });

  test('with a counter the controller chooses as it resolves', () => {
    const g = boiler(1);
    g.act(0).activate(BOILER.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('Remove a plague counter from it');
    g.passAll();
    g.expect.counters(BOILER.name, {});
  });

  test('the third counter sacrifices it and destroys every nonland permanent of every player', () => {
    const g = boiler(2);
    g.act(0).activate(BOILER.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('Put a plague counter on it');
    g.passAll();
    g.expect.zone(BOILER.name, 'graveyard');
    g.expect.zone(BEAR.name, 'graveyard');
    g.expect.zone(RELIC.name, 'graveyard');
    g.expect.zone('Swamp', 'battlefield');
  });
});

describe('Vile Requiem', () => {
  const requiem = (verses: number) =>
    game(3)
      .seat(0)
      .battlefield(REQUIEM.name, { counters: { verse: verses } })
      .battlefield('Swamp', 'Swamp')
      .seat(1)
      .battlefield(BEAR.name)
      .seat(2)
      .battlefield(BEAR.name)
      .at('precombatMain', { active: 0 })
      .build();

  test('as many targets as it had verse counters when activated, after being sacrificed', () => {
    const g = requiem(2);
    g.act(0).activate(REQUIEM.name);
    const d = g.state.pending;
    expect(d?.kind === 'targets' ? d.specs[0]?.max : -1).toBe(2);
    g.act(0).chooseTargets({ name: BEAR.name, seat: 1 }, { name: BEAR.name, seat: 2 });
    g.act(0).payAuto();
    g.expect.zone(REQUIEM.name, 'graveyard');
    g.passAll();
    g.expect.noObject(BEAR.name, { zone: 'battlefield' });
  });

  test('with no counters it destroys nothing', () => {
    const g = requiem(0);
    g.act(0).activate(REQUIEM.name, { pay: true });
    g.passAll();
    g.expect.zone(REQUIEM.name, 'graveyard');
    expect(
      g.state.battlefield.filter((id) => g.state.objects[id]?.zone === 'battlefield'),
    ).toHaveLength(4);
  });
});

describe('Primal Vigor', () => {
  test('every player’s tokens are doubled, and two of them make four times as many', () => {
    for (const [copies, tokens] of [
      [1, 2],
      [2, 4],
    ] as const) {
      let b = game(3).seat(0).battlefield(VIGOR.name);
      if (copies === 2) b = b.seat(1).battlefield(VIGOR.name);
      const g = b
        .seat(2)
        .battlefield('Forest')
        .hand(RAISE.name)
        .at('precombatMain', { active: 2 })
        .build();
      g.act(2).cast(RAISE.name, { pay: true });
      g.passAll();
      expect(
        g.state.battlefield.filter((id) => (g.state.objects[id]?.token ?? null) !== null),
      ).toHaveLength(tokens);
    }
  });

  test('+1/+1 counters on any player’s creature are doubled', () => {
    const g = game()
      .seat(0)
      .battlefield(VIGOR.name)
      .battlefield('Forest')
      .hand(GROW.name)
      .seat(1)
      .battlefield(BEAR.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(GROW.name, { targets: [BEAR.name], pay: true });
    g.passAll();
    g.expect.counters(BEAR.name, { '+1/+1': 2 });
  });
});

describe('the rulings', () => {
  test('two Vigors make four counters of one', () => {
    const g = game()
      .seat(0)
      .battlefield(VIGOR.name)
      .battlefield('Forest')
      .hand(GROW.name)
      .seat(1)
      .battlefield(VIGOR.name)
      .battlefield(BEAR.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(GROW.name, { targets: [BEAR.name], pay: true });
    g.passAll();
    g.expect.counters(BEAR.name, { '+1/+1': 4 });
  });

  test('the Boiler’s trigger is not stopped by removing a counter in response', () => {
    const g = game()
      .seat(0)
      .battlefield(BOILER.name, { counters: { plague: 2 } })
      .battlefield('Swamp', 'Forest', 'Swamp', 'Swamp', 'Forest', 'Swamp')
      .seat(1)
      .battlefield(BEAR.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(BOILER.name, { pay: true });
    g.act(0).pass();
    g.act(1).pass();
    g.act(0).chooseOption('Put a plague counter on it');
    // The state trigger is on the stack; remove a counter above it.
    g.act(0).activate(BOILER.name, { pay: true });
    g.act(0).pass();
    g.act(1).pass();
    g.act(0).chooseOption('Remove a plague counter from it');
    g.expect.counters(BOILER.name, { plague: 2 });
    g.passAll();
    g.expect.zone(BOILER.name, 'graveyard');
    g.expect.zone(BEAR.name, 'graveyard');
  });
});

describe('Deepfire Elemental', () => {
  const elemental = (lands: number) =>
    game()
      .seat(0)
      .battlefield(ELEMENTAL.name)
      .battlefield(...Array.from({ length: lands }, () => 'Swamp'))
      .seat(1)
      .battlefield(BEAR.name)
      .battlefield(RELIC.name)
      .at('precombatMain', { active: 0 })
      .build();

  test('X is announced, and only a permanent with that mana value can be targeted', () => {
    const g = elemental(9);
    g.act(0).activate(ELEMENTAL.name);
    const d = g.state.pending;
    // The Bear (mana value 2), the Relic (4); the Elemental itself (6) would cost 13 mana.
    expect(d?.kind === 'chooseX' ? d.values : null).toEqual([2, 4]);
    g.act(0).chooseX(4);
    const targets = g.state.pending;
    expect(targets?.kind === 'targets' ? targets.specs[0]?.legal.length : 0).toBe(1);
    g.act(0).chooseTargets(RELIC.name);
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(RELIC.name, 'graveyard');
    g.expect.zone(BEAR.name, 'battlefield');
  });

  test('it is not offered when no X both has a target and can be paid', () => {
    const g = elemental(4);
    expect(g.act(0).try.activate(ELEMENTAL.name).ok).toBe(false);
  });
});

describe('Night Soil', () => {
  const soil = (mine: string[], theirs: string[], third: string[] = []) => {
    let b = game(3).seat(0).battlefield(SOIL.name).battlefield('Swamp');
    if (mine.length > 0) b = b.graveyard(...mine);
    b = b.seat(1);
    if (theirs.length > 0) b = b.graveyard(...theirs);
    b = b.seat(2);
    if (third.length > 0) b = b.graveyard(...third);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('an opponent’s graveyard can pay, and the two cards are exiled', () => {
    const g = soil([], [BEAR.name, BEAR.name]);
    g.act(0).activate(SOIL.name, { pay: true });
    g.passAll();
    expect(g.state.seats[1]?.graveyard).toHaveLength(0);
    expect(g.state.battlefield).toHaveLength(3);
  });

  test('two graveyards: the cards must be of one of them', () => {
    const g = soil([BEAR.name, BEAR.name], [BEAR.name, BEAR.name], [BEAR.name]);
    g.act(0).activate(SOIL.name, { pay: true });
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected the exile question');
    // One card alone in seat 2's graveyard is not offered.
    expect(d.legal).toHaveLength(4);
    const ofSeat = (seat: number) => d.legal.filter((id) => d.sameGraveyard?.[id] === seat);
    const answer = (objects: readonly (typeof d.legal)[number][]) =>
      applyAction(g.state, 0, { kind: 'chooseCards', objects });
    expect(answer([...ofSeat(0).slice(0, 1), ...ofSeat(1).slice(0, 1)]).ok).toBe(false);
    expect(answer(ofSeat(1)).ok).toBe(true);
    // The listed actions offer the answers within one graveyard only.
    const listed = getLegalActions(g.state, 0).filter((x) => x.kind === 'chooseCards');
    expect(listed).toHaveLength(2);
  });

  test('one creature card in each graveyard cannot pay it', () => {
    const g = soil([BEAR.name], [BEAR.name], [BEAR.name]);
    expect(g.act(0).try.activate(SOIL.name).ok).toBe(false);
  });
});
