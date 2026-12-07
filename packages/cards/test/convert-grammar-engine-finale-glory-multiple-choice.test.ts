// Finale of Glory and Multiple Choice (deck support issue 831): the real Oracle text, read through the grammar only, defined in an engine scenario and played through applyAction
// in games of three seats (every rule here must hold with more than one opponent).
//
// Finale of Glory: "If X is 10 or more, also create X 4/4 white Angel creature tokens with flying and vigilance." (CR 107.3a: X is announced as the spell is cast; CR 608.2c: the
// instructions are followed in order, the second only when its test holds).
// Multiple Choice: a test of X on each line (CR 107.3a, 608.2c); "you may choose a player" is the controller's choice of any player (CR 608.2d, 102.1) and "they return a creature they
// control to its owner's hand" is that player's own choice (CR 608.2d, 101.4); "do all of the above" does the instructions of the lines above when X is 4 or more (CR 608.2c).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const FINALE = parsed(
  'Finale of Glory',
  'Sorcery',
  'Create X 2/2 white Soldier creature tokens with vigilance. If X is 10 or more, also create X 4/4 white Angel creature tokens with flying and vigilance.',
  { manaCost: '{X}{W}{W}', colors: ['W'] },
);
const CHOICE = parsed(
  'Multiple Choice',
  'Sorcery',
  "If X is 1, scry 1, then draw a card.\nIf X is 2, you may choose a player. They return a creature they control to its owner's hand.\nIf X is 3, create a 4/4 blue and red Elemental creature token.\nIf X is 4 or more, do all of the above.",
  { manaCost: '{X}{U}', colors: ['U'] },
);
const FILLER = Array.from({ length: 30 }, () => 'Island');
const BEARS = 'Grizzly Bears';
const HAWK = "Healer's Hawk";

describe('the cards are valid', () => {
  test.each([FINALE, CHOICE])('$name', (definition: CardDefinition) => {
    expect(validateCard(definition)).toEqual([]);
  });
});

describe('Finale of Glory', () => {
  const game = () =>
    scenario({ seats: 3 })
      .define(FINALE)
      .seat(0)
      .hand(FINALE.name)
      .battlefield('Plains', { count: 14 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('reads as X Soldiers and, when X is 10 or more, X Angels as well', () => {
    expect(FINALE.faces[0]?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'createToken', count: { kind: 'x' } },
        {
          kind: 'conditional',
          condition: { kind: 'xAtLeast', value: 10 },
          effect: { kind: 'createToken', count: { kind: 'x' } },
        },
      ],
    });
  });

  test('X of 0 makes nothing', () => {
    const g = game();
    g.act(0).cast(FINALE.name, { x: 0, pay: true });
    g.passAll();
    g.expect.noObject('Soldier');
    g.expect.noObject('Angel');
  });

  test('X of 3 makes three Soldiers and no Angel', () => {
    const g = game();
    g.act(0).cast(FINALE.name, { x: 3, pay: true });
    g.passAll();
    g.expect.zone('Soldier', 'battlefield', { seat: 0, count: 3 });
    g.expect.noObject('Angel');
    g.expect.invariants();
  });

  test('X of 9 makes nine Soldiers and no Angel', () => {
    const g = game();
    g.act(0).cast(FINALE.name, { x: 9, pay: true });
    g.passAll();
    g.expect.zone('Soldier', 'battlefield', { seat: 0, count: 9 });
    g.expect.noObject('Angel');
  });

  test('X of 10 makes ten Soldiers and ten Angels, all under the controller', () => {
    const g = game();
    g.act(0).cast(FINALE.name, { x: 10, pay: true });
    g.passAll();
    g.expect.zone('Soldier', 'battlefield', { seat: 0, count: 10 });
    g.expect.zone('Angel', 'battlefield', { seat: 0, count: 10 });
    g.expect.noObject('Soldier', { seat: 1 });
    g.expect.noObject('Angel', { seat: 2 });
    g.expect.pt('Angel[0]', 4, 4);
    g.expect.invariants();
  });
});

describe('Multiple Choice', () => {
  const ISLANDS = 6;
  const game = (opponentCreatures = true) => {
    const b = scenario({ seats: 3 })
      .define(CHOICE)
      .seat(0)
      .hand(CHOICE.name)
      .battlefield('Island', { count: ISLANDS })
      .battlefield(BEARS)
      .library(...FILLER)
      // Different life totals: "choose a player" is any player, not the ones with the most life.
      .seat(1)
      .life(10)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER);
    if (opponentCreatures) {
      b.seat(1).battlefield(HAWK);
      b.seat(2).battlefield(BEARS, HAWK);
    }
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test('reads as a test of X on every line and the lines above, without their tests, under X of 4 or more', () => {
    const effect = CHOICE.faces[0]?.spell?.effect;
    expect(effect).toMatchObject({ kind: 'sequence' });
    const last = effect?.kind === 'sequence' ? effect.effects.at(-1) : undefined;
    expect(last).toMatchObject({ kind: 'conditional', condition: { kind: 'xAtLeast', value: 4 } });
    const inner = last?.kind === 'conditional' ? JSON.stringify(last.effect) : '';
    expect(inner).toContain('"scry"');
    expect(inner).toContain('"choosePlayer"');
    expect(inner).toContain('"createToken"');
    expect(inner).not.toContain('xAtLeast');
  });

  test('X of 0 has no effect', () => {
    const g = game();
    g.act(0).cast(CHOICE.name, { x: 0, pay: true });
    g.passAll();
    g.expect.handSize(0, 0);
    g.expect.noObject('Elemental');
    g.expect.pending('priority', 0);
    g.expect.invariants();
  });

  test('X of 1 scries 1 and draws a card, nothing else', () => {
    const g = game();
    g.act(0).cast(CHOICE.name, { x: 1, pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('arrangeCards');
    g.act(0).arrange({ top: ['Island[0]'] });
    g.expect.handSize(0, 1);
    g.expect.noObject('Elemental');
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('X of 2: the controller may choose any player (every player is offered) and that player returns a creature of their own choice', () => {
    const g = game();
    g.act(0).cast(CHOICE.name, { x: 2, pay: true });
    g.passAll();
    g.act(0).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error(`expected the player choice, got ${d?.kind}`);
    expect(d.purpose).toBe('playerChoice');
    expect([...d.options].sort()).toEqual(['seat:0', 'seat:1', 'seat:2']);
    g.act(0).chooseOption('seat:2');
    // The chosen player picks which of their creatures goes back.
    const pick = g.state.pending;
    if (pick?.kind !== 'choosePermanent') {
      throw new Error(`expected the creature choice, got ${pick?.kind}`);
    }
    expect(pick.seat).toBe(2);
    g.act(2).choosePermanents({ name: HAWK, zone: 'battlefield', seat: 2 });
    g.expect.zone(HAWK, 'hand', { seat: 2 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.zone(HAWK, 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('X of 2: the controller may choose themself', () => {
    const g = game(false);
    g.act(0).cast(CHOICE.name, { x: 2, pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseOption('seat:0');
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('X of 2: declining the offer returns nothing', () => {
    const g = game();
    g.act(0).cast(CHOICE.name, { x: 2, pay: true });
    g.passAll();
    g.act(0).decline();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(HAWK, 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.zone(HAWK, 'battlefield', { seat: 2 });
    g.expect.pending('priority', 0);
  });

  test('X of 2: a chosen player with no creature returns nothing', () => {
    const g = game(false);
    g.act(0).cast(CHOICE.name, { x: 2, pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseOption('seat:1');
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.pending('priority', 0);
  });

  test('X of 3 makes one 4/4 blue and red Elemental and does nothing else', () => {
    const g = game();
    g.act(0).cast(CHOICE.name, { x: 3, pay: true });
    g.passAll();
    g.expect.zone('Elemental', 'battlefield', { seat: 0, count: 1 });
    g.expect.pt('Elemental', 4, 4);
    g.expect.handSize(0, 0);
    g.expect.zone(HAWK, 'battlefield', { seat: 1 });
    g.expect.pending('priority', 0);
    g.expect.invariants();
  });

  test('X of 4 does all of the above once: scry and draw, a player returns a creature, and one Elemental', () => {
    const g = game();
    g.act(0).cast(CHOICE.name, { x: 4, pay: true });
    g.passAll();
    g.act(0).arrange({ top: ['Island[0]'] });
    g.act(0).accept();
    // Seat 1 controls one creature only: nothing is asked, it goes back to its owner's hand.
    g.act(0).chooseOption('seat:1');
    g.expect.handSize(0, 1);
    g.expect.zone(HAWK, 'hand', { seat: 1 });
    g.expect.zone('Elemental', 'battlefield', { seat: 0, count: 1 });
    g.expect.pending('priority', 0);
    g.expect.invariants();
  });

  test('X of 5 does the same as X of 4 (the exact tests are false, so nothing is done twice)', () => {
    const g = game();
    g.act(0).cast(CHOICE.name, { x: 5, pay: true });
    g.passAll();
    g.act(0).arrange({ top: ['Island[0]'] });
    g.act(0).decline();
    g.expect.handSize(0, 1);
    g.expect.zone('Elemental', 'battlefield', { seat: 0, count: 1 });
    g.expect.zone(HAWK, 'battlefield', { seat: 1 });
    g.expect.pending('priority', 0);
  });
});

describe('the lines refuse what they cannot read', () => {
  const text = (body: string) => {
    const card: GoldenCard = {
      oracleId: 'synthetic',
      name: 'SYNTHETIC Refusal',
      layout: 'normal',
      colorIdentity: ['U'],
      edhrecRank: null,
      faces: [
        {
          name: 'SYNTHETIC Refusal',
          manaCost: '{X}{U}',
          typeLine: 'Sorcery',
          oracleText: body,
          power: null,
          toughness: null,
          loyalty: null,
          defense: null,
          colors: ['U'],
        },
      ],
      source: 'SYNTHETIC',
      acceptance: false,
    } as unknown as GoldenCard;
    return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES).support;
  };

  test('"do all of the above" with nothing above it is not read', () => {
    expect(text('If X is 4 or more, do all of the above.').status).toBe('unsupported');
  });

  test('"do all of the above" after a line with no test of X is not read', () => {
    expect(text('Draw a card.\nIf X is 4 or more, do all of the above.').status).toBe(
      'unsupported',
    );
  });

  test('"they return" without a player chosen before it is not read', () => {
    expect(text("If X is 2, they return a creature they control to its owner's hand.").status).toBe(
      'unsupported',
    );
  });
});
