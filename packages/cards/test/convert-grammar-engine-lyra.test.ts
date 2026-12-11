// Lyra, Tolarian Archangel (deck support, Bard): the wording of the REAL card, read through the grammar only (never a fixture), defined in an engine scenario and played through applyAction.
// The names start with "SYNTHETIC"; the Oracle text is that of the golden corpus ("~" is the card's name).
//
// "Flying / At the beginning of each end step, if you've drawn three or more cards this turn, create a 3/3 blue Angel creature token with flying. /
// {3}{U}{U}: Until end of turn, whenever ~ deals combat damage to a player, draw two cards."
// (CR 603.4 intervening if, 603.7 delayed triggered abilities, 603.7c, 510.2, 514.2, 121.1, 111.1. No rulings on Scryfall: none to follow.)
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LYRA = parsed(
  'SYNTHETIC Parsed Lyra',
  'Legendary Creature — Angel Wizard',
  "Flying\nAt the beginning of each end step, if you've drawn three or more cards this turn, create a 3/3 blue Angel creature token with flying.\n{3}{U}{U}: Until end of turn, whenever ~ deals combat damage to a player, draw two cards.",
  { manaCost: '{3}{U}{U}', colors: ['U'], power: '3', toughness: '3' },
);
const DRAW = (n: string, word: string) =>
  parsed(`SYNTHETIC Parsed Draw ${n}`, 'Instant', `Draw ${word} cards.`, {
    manaCost: '{U}',
    colors: ['U'],
  });
const DRAW_TWO = DRAW('Two', 'two');
const DRAW_ONE = parsed('SYNTHETIC Parsed Draw One', 'Instant', 'Draw a card.', {
  manaCost: '{U}',
  colors: ['U'],
});
const DRAW_THREE = DRAW('Three', 'three');

const FILLER = Array.from({ length: 30 }, () => 'Island');
const LANDS = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island'];

describe('the card is valid and reads as the Oracle text says', () => {
  test('valid: an end step trigger with an intervening if, and an activated ability that delays', () => {
    expect(validateCard(LYRA)).toEqual([]);
    const abilities = LYRA.faces[0]?.abilities ?? [];
    expect(abilities).toContainEqual({
      kind: 'triggered',
      trigger: { kind: 'endStep', whose: 'each' },
      interveningIf: {
        kind: 'amountIs',
        amount: { kind: 'cardsDrawnThisTurn' },
        compare: { cmp: 'atLeast', value: 3 },
      },
      effect: expect.objectContaining({ kind: 'createToken' }),
    });
    expect(abilities).toContainEqual({
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['3', 'U', 'U'] }],
      effect: {
        kind: 'delayedCombatDamage',
        objects: { kind: 'this' },
        until: 'endOfTurn',
        effect: { kind: 'draw', player: { kind: 'you' }, count: 2 },
      },
    });
  });
});

describe('Lyra: the end step trigger', () => {
  const board = (opts: { seats?: 2 | 3; active?: 0 | 1 } = {}) => {
    const b = scenario({ seats: opts.seats ?? 3 })
      .define(LYRA)
      .define(DRAW_ONE)
      .define(DRAW_TWO)
      .define(DRAW_THREE)
      .seat(0)
      .library(...FILLER)
      .hand(DRAW_ONE.name, DRAW_TWO.name, DRAW_THREE.name)
      .battlefield(LYRA.name)
      .battlefield(...LANDS)
      .seat(1)
      .library(...FILLER)
      .hand(DRAW_ONE.name, DRAW_THREE.name)
      .battlefield(...LANDS);
    if ((opts.seats ?? 3) === 3) b.seat(2).library(...FILLER);
    return b.at('precombatMain', { active: opts.active ?? 0 }).build();
  };
  const endStep = (g: ScenarioGame) => {
    g.advanceTo('end');
    g.passAll();
  };

  test('three cards drawn this turn: a 3/3 blue Angel with flying at the end step', () => {
    const g = board();
    g.act(0).cast(DRAW_THREE.name, { pay: true });
    g.passAll();
    endStep(g);
    g.expect.zone('Angel', 'battlefield', { seat: 0 });
    g.expect.pt('Angel', 3, 3);
    g.expect.derived('Angel', { colors: ['U'], keywords: ['flying'], subtypes: ['Angel'] });
    g.expect.invariants();
  });

  test('two cards drawn is not enough, and three drawn by two spells is', () => {
    const fewer = board();
    fewer.act(0).cast(DRAW_TWO.name, { pay: true });
    fewer.passAll();
    endStep(fewer);
    fewer.expect.noObject('Angel');

    const g = board();
    g.act(0).cast(DRAW_TWO.name, { pay: true });
    g.passAll();
    g.act(0).cast(DRAW_ONE.name, { pay: true });
    g.passAll();
    endStep(g);
    g.expect.zone('Angel', 'battlefield', { seat: 0 });
  });

  test('"each end step": it triggers in an opponent’s end step too, for the cards its controller drew in that turn', () => {
    const g = board({ seats: 2, active: 1 });
    // Lyra's controller draws three cards in the opponent's turn (instants), so the trigger of the opponent's end step makes the token.
    g.act(1).pass();
    g.act(0).cast(DRAW_THREE.name, { pay: true });
    g.passAll();
    endStep(g);
    g.expect.zone('Angel', 'battlefield', { seat: 0 });
  });

  test('cards an opponent drew are not counted: no token', () => {
    const g = board();
    g.act(0).pass();
    g.act(1).cast(DRAW_THREE.name, { pay: true });
    g.passAll();
    endStep(g);
    g.expect.noObject('Angel');
  });
});

describe('Lyra: until end of turn, combat damage to a player draws two', () => {
  const board = (extra: { second?: boolean } = {}) => {
    const b = scenario({ seats: 3 })
      .define(LYRA)
      .seat(0)
      .library(...FILLER)
      .battlefield(LYRA.name)
      .battlefield('Grizzly Bears')
      .battlefield(...LANDS, 'Island', 'Island', 'Island');
    void extra;
    return b
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  };
  const activate = (g: ScenarioGame) => {
    g.act(0).activate(LYRA.name, { pay: true });
    g.passAll();
  };
  const attack = (g: ScenarioGame, attackers: readonly string[], target = 1) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers(
      attackers.map((attacker) => ({ attacker, target: { player: target } })),
    );
    g.passAll();
    g.advanceTo('combatDamage');
    g.passAll();
  };

  test('activated before combat: Lyra deals combat damage to a player and its controller draws two', () => {
    const g = board();
    activate(g);
    g.expect.handSize(0, 0);
    attack(g, [LYRA.name]);
    g.expect.life(1, 37);
    g.expect.handSize(0, 2);
    g.expect.invariants();
  });

  test('without the activation Lyra draws nothing', () => {
    const g = board();
    attack(g, [LYRA.name]);
    g.expect.life(1, 37);
    g.expect.handSize(0, 0);
  });

  test('another creature’s combat damage does not draw: only Lyra’s', () => {
    const g = board();
    activate(g);
    attack(g, ['Grizzly Bears']);
    g.expect.life(1, 38);
    g.expect.handSize(0, 0);
  });

  test('any player may be the one damaged (three seats)', () => {
    const g = board();
    activate(g);
    attack(g, [LYRA.name], 2);
    g.expect.life(2, 37);
    g.expect.handSize(0, 2);
  });

  test('two activations make two delayed abilities: four cards', () => {
    const g = board();
    activate(g);
    activate(g);
    attack(g, [LYRA.name]);
    g.expect.handSize(0, 4);
  });

  test('it ends with the turn: the next turn’s damage draws nothing', () => {
    const g = board();
    activate(g);
    // Every other player takes a turn, and then it is Lyra's controller's again.
    do g.advanceTo('precombatMain', { turn: 'next' });
    while (g.state.turn.activeSeat !== 0);
    g.expect.step('precombatMain', { active: 0 });
    const before = g.state.seats[0]?.hand.length ?? 0;
    attack(g, [LYRA.name]);
    expect(g.state.seats[0]?.hand.length).toBe(before);
  });
});
