// The Ruinous Powers deck request (issue 163), group 2. Lines are the real Oracle text of the deck's cards (name replaced by ~) with the nodes the grammar produces.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

describe('Plague Drone: "If an opponent would gain life, that player loses that much life instead."', () => {
  const LINE = 'If an opponent would gain life, that player loses that much life instead.';
  test('reads as the life-gain-to-loss replacement for opponents', () => {
    expect(readAll(LINE, 'creature', ['Insect']).abilities).toEqual([
      { kind: 'replacement', replacement: { kind: 'lifeGainToLoss', players: 'opponents' } },
    ]);
  });
  test('near misses are dropped', () => {
    for (const text of [
      'If a player would gain life, that player loses that much life instead.',
      'If an opponent would gain life, you lose that much life instead.',
    ]) {
      expect(dropped(text, 'creature').text).toBe(text);
    }
  });
});

describe('Knight Rampager: "When ~ dies, it deals 4 damage to target opponent chosen at random."', () => {
  const LINE = 'When ~ dies, it deals 4 damage to target opponent chosen at random.';
  test('reads as a triggered ability with one random opponent slot', () => {
    const ability = readAll(LINE, 'creature', ['Dragon']).abilities[0];
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'dies' },
      targets: [{ what: { kind: 'player', filter: 'opponent' }, random: true }],
    });
  });
  test('"target opponent chosen at random from among all players" is still dropped', () => {
    const text =
      'When ~ dies, it deals 4 damage to target opponent chosen at random from among all players.';
    expect(dropped(text, 'creature').text).toBe(text);
  });

  test('in a game of three, exactly one opponent takes the damage and the controller does not', () => {
    const card = parsed('SYNTHETIC Parsed Rampager', 'Creature — Dragon', LINE, {
      manaCost: '{R}',
      power: '1',
      toughness: '1',
      colors: ['R'],
    });
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .library('Plains', 'Plains', 'Plains')
      .hand('Lightning Bolt')
      .battlefield('Mountain', card.name)
      .seat(1)
      .library('Plains', 'Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains', 'Plains')
      .seat(0)
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [card.name], pay: true });
    g.passAll();
    const lives = g.state.seats.map((s) => s.life);
    expect(lives[0]).toBe(40);
    expect([lives[1], lives[2]].sort()).toEqual([36, 40]);
  });
});

describe('Seeker of Slaanesh: "Each opponent must attack with at least one creature each combat if able."', () => {
  const LINE = 'Each opponent must attack with at least one creature each combat if able.';
  test('reads as the opponentsMustAttack static ability', () => {
    expect(readAll(LINE, 'creature', ['Demon']).abilities).toEqual([
      { kind: 'static', static: { kind: 'opponentsMustAttack' } },
    ]);
  });
  test('near misses are dropped', () => {
    for (const text of [
      'Each player must attack with at least one creature each combat if able.',
      'Each opponent must attack with at least two creatures each combat if able.',
    ]) {
      expect(dropped(text, 'creature').text).toBe(text);
    }
  });
});

describe('Khârn the Betrayer: "~ attacks or blocks each combat if able."', () => {
  test('is the two requirements, each its own static ability', () => {
    expect(
      readAll('~ attacks or blocks each combat if able.', 'creature', ['Astartes']).abilities,
    ).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'restriction',
          subject: { kind: 'this' },
          restriction: 'attacksEachCombat',
        },
      },
      {
        kind: 'static',
        static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'mustBlock' },
      },
    ]);
  });
});

describe('Great Unclean One: "... each opponent loses 2 life. Then for each opponent who has less life than you, create ..."', () => {
  const TEXT =
    'At the beginning of your end step, each opponent loses 2 life. Then for each opponent who has less life than you, create a 1/3 black Demon creature token named Plaguebearer of Nurgle.';
  test('"has less life than you" is the opponents with fewer life, read when the instruction runs', () => {
    const card = parsed('SYNTHETIC Parsed Unclean One', 'Creature — Demon', TEXT, {
      manaCost: '{4}{B}',
      power: '4',
      toughness: '4',
      colors: ['B'],
    });
    const g = scenario({ seats: 4 })
      .define(card)
      .seat(0)
      .library('Plains', 'Plains', 'Plains')
      .battlefield(card.name)
      .seat(1)
      .library('Plains', 'Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains', 'Plains')
      .seat(3)
      .library('Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();
    // Life totals are set through the game state: seat 0 has 40; seat 1 has 41 (42 - no: 41 loses 2 and has 39, less than 40), seat 2 has 42 (40, not less), seat 3 has 30.
    const set = (seat: 0 | 1 | 2 | 3, life: number) => {
      g.state.seats[seat] = { ...g.state.seats[seat], life } as never;
    };
    set(1, 41);
    set(2, 42);
    set(3, 30);
    g.advanceTo('end');
    g.passAll();
    const tokens = g.state.battlefield
      .map((id) => g.state.objects[id])
      .filter((o) => o?.token !== null && o?.token !== undefined);
    expect(g.state.seats.map((s) => s.life)).toEqual([40, 39, 40, 28]);
    expect(tokens).toHaveLength(2);
  });
});

describe('Mutalith Vortex Beast: "flip a coin for each opponent you have ..."', () => {
  const TEXT =
    'When ~ enters, flip a coin for each opponent you have. For each flip you win, draw a card. For each flip you lose, ~ deals 3 damage to that player.';
  test('reads as one coinFlipPerOpponent whose lost flips damage that player', () => {
    const ability = readAll(TEXT, 'creature', ['Mutant']).abilities[0];
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield' },
      effect: {
        kind: 'coinFlipPerOpponent',
        win: { kind: 'draw', player: { kind: 'you' }, count: 1 },
        lose: { kind: 'dealDamage', amount: 3, to: { kind: 'chosenPlayer' } },
      },
    });
  });
  test('"each player" and another recipient are dropped', () => {
    const text =
      'When ~ enters, flip a coin for each opponent you have. For each flip you win, draw a card. For each flip you lose, ~ deals 3 damage to each opponent.';
    expect(dropped(text, 'creature').text).toBe(text);
  });

  test('in a game of four, one coin is called for each opponent; a won flip draws, a lost one damages that opponent only', () => {
    const card = parsed('SYNTHETIC Parsed Vortex', 'Creature — Mutant', TEXT, {
      manaCost: '{R}',
      power: '1',
      toughness: '1',
      colors: ['R'],
    });
    const outcomes = new Set<string>();
    for (let seed = 1; seed <= 20; seed += 1) {
      const g = scenario({ seats: 4 })
        .seed(seed)
        .define(card)
        .seat(0)
        .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains')
        .hand(card.name)
        .battlefield('Mountain')
        .seat(1)
        .library('Plains', 'Plains', 'Plains')
        .seat(2)
        .library('Plains', 'Plains', 'Plains')
        .seat(3)
        .library('Plains', 'Plains', 'Plains')
        .seat(0)
        .at('precombatMain', { active: 0 })
        .build();
      g.act(0).cast(card.name, { pay: true });
      g.passAll();
      // One call for each of the three opponents.
      for (let i = 0; i < 3; i += 1) {
        const d = g.state.pending;
        if (d?.kind !== 'chooseOption') throw new Error(`expected the call for flip ${i + 1}`);
        expect(d.seat).toBe(0);
        expect(d.options).toEqual(['Heads', 'Tails']);
        g.act(0).chooseOption('Heads');
      }
      g.passAll();
      const lives = g.state.seats.map((s) => s.life);
      const lost = lives.slice(1).filter((life) => life === 37).length;
      const drawn = g.state.seats[0]?.cardsDrawnThisTurn ?? 0;
      expect(lives[0]).toBe(40);
      expect(lives.slice(1).every((life) => life === 40 || life === 37)).toBe(true);
      // Each of the three flips is won (a card) or lost (3 damage to its opponent): never both, never neither.
      expect(lost + drawn).toBe(3);
      outcomes.add(`${drawn}`);
      g.expect.invariants();
    }
    expect(outcomes.size).toBeGreaterThan(1);
  });
});
