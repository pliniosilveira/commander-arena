// "As an additional cost to cast this spell, reveal a colorless creature card from your hand." then an effect that reads the revealed card (Calamity of the Titans, Titan's Presence, as
// SYNTHETIC spells): `Cost` `behold` with `handOnly`, the amount `revealedCard` and the condition `powerAtMostAmount`. Pins: CR 118.8 and 601.2b (an additional cost chosen as the spell is
// cast; it cannot be cast with no card to reveal), CR 701.20a (the card is revealed and stays in the hand), CR 608.2h (the spell uses the mana value and power the card had as it was
// revealed, even when the card has left the hand), CR 202.3 (mana value), CR 208.1 (power). Three seats, so "each" reaches the permanents of every player. The cards are SYNTHETIC but for
// the real Grizzly Bears, Llanowar Elves, Serra Angel, Island and Plains.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SWEEP = 'SYNTHETIC Revealed Sweep';
const SNIPE = 'SYNTHETIC Revealed Snipe';
const TITAN = 'SYNTHETIC Colorless Titan';
const SMALL_TITAN = 'SYNTHETIC Colorless Imp';
const BEARS = 'Grizzly Bears';

const colorless = { types: ['creature' as const], colorless: true as const };

const sweep: CardDefinition = singleFace({
  name: SWEEP,
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    "SYNTHETIC: As an additional cost, reveal a colorless creature card from your hand. Exile each creature and planeswalker with mana value less than the revealed card's mana value.",
  additionalCosts: [{ kind: 'behold', filter: colorless, handOnly: true }],
  spell: {
    effect: {
      kind: 'exile',
      objects: {
        kind: 'each',
        filter: {
          anyOf: [{ types: ['creature'] }, { types: ['planeswalker'] }],
          manaValueBelow: { kind: 'revealedCard', stat: 'manaValue' },
        },
      },
    },
  },
});

const snipe: CardDefinition = singleFace({
  name: SNIPE,
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    "SYNTHETIC: As an additional cost, reveal a colorless creature card from your hand. Exile target creature if its power is less than or equal to the revealed card's power.",
  additionalCosts: [{ kind: 'behold', filter: colorless, handOnly: true }],
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect: {
      kind: 'conditional',
      condition: {
        kind: 'powerAtMostAmount',
        of: { kind: 'target', id: 't1' },
        amount: { kind: 'revealedCard', stat: 'power' },
      },
      effect: { kind: 'exile', objects: { kind: 'target', id: 't1' } },
    },
  },
});

const creature = (name: string, cost: string[], power: number): CardDefinition =>
  singleFace({
    name,
    manaCost: cost,
    types: ['creature'],
    subtypes: ['Eldrazi'],
    colors: [],
    colorIdentity: [],
    power,
    toughness: power,
    oracleText: '',
  });

const build = () =>
  scenario({ seats: 3 })
    .define(sweep)
    .define(snipe)
    .define(creature(TITAN, ['5'], 6))
    .define(creature(SMALL_TITAN, ['2'], 2))
    .seat(0)
    .hand(SWEEP, SNIPE, TITAN, SMALL_TITAN, BEARS)
    .pool('U')
    .battlefield(BEARS) // mana value 2, power 2
    .seat(1)
    .battlefield('Llanowar Elves', 'Serra Angel') // mana values 1 and 5, power 1 and 4
    .seat(2)
    .battlefield(BEARS)
    .at('precombatMain', { active: 0, turn: 1 })
    .build();

describe('the SYNTHETIC cards are valid', () => {
  test('validateCard accepts both', () => {
    expect(validateCard(sweep)).toEqual([]);
    expect(validateCard(snipe)).toEqual([]);
  });

  test('revealedCard without the cost is refused', () => {
    const bad = singleFace({
      name: 'SYNTHETIC No Reveal',
      manaCost: ['U'],
      types: ['sorcery'],
      colors: ['U'],
      colorIdentity: ['U'],
      oracleText: 'SYNTHETIC.',
      spell: {
        effect: {
          kind: 'gainLife',
          player: { kind: 'you' },
          amount: { kind: 'revealedCard', stat: 'power' },
        },
      },
    });
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });
});

describe('reveal a colorless creature card from your hand, then read it', () => {
  test('the revealed card stays in the hand and is revealed to the table', () => {
    const g = build();
    g.act(0).cast(SWEEP);
    g.act(0).payAuto();
    g.act(0).chooseCards(TITAN);
    g.expect.eventLog([{ kind: 'cardsRevealed', from: 'hand' }]);
    g.expect.zone(TITAN, 'hand', { seat: 0 });
  });

  test('only a colorless creature card is offered; a colored creature is not', () => {
    const g = build();
    g.act(0).cast(SWEEP);
    g.act(0).payAuto();
    const pending = g.state.pending;
    expect(pending?.kind === 'chooseCards' ? pending.legal : []).toHaveLength(2);
  });

  test('without a colorless creature card in hand the spell cannot be cast', () => {
    const g = scenario({ seats: 3 })
      .define(sweep)
      .seat(0)
      .hand(SWEEP, BEARS)
      .pool('U')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.expect.illegal(0, { cast: SWEEP });
  });

  test('"each creature with mana value less than the revealed card" exiles the permanents of every player', () => {
    const g = build();
    // The revealed card has mana value 5: the Bears (2) of seats 0 and 2 and the Elves (1) go; the Angel (5) stays.
    g.act(0).cast(SWEEP);
    g.act(0).payAuto();
    g.act(0).chooseCards(TITAN);
    g.passAll();
    g.expect.zone(BEARS, 'exile', { count: 2 });
    g.expect.zone('Llanowar Elves', 'exile', { seat: 1 });
    g.expect.zone('Serra Angel', 'battlefield', { seat: 1 });
  });

  test('a card of a smaller mana value exiles fewer', () => {
    const g = build();
    g.act(0).cast(SWEEP);
    g.act(0).payAuto();
    g.act(0).chooseCards(SMALL_TITAN);
    g.passAll();
    // Mana value 2: only the Elves (1) is below it.
    g.expect.zone('Llanowar Elves', 'exile', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
  });

  test('the spell keeps the mana value and power of the card as it was revealed (CR 608.2h)', () => {
    const g = build();
    g.act(0).cast(SWEEP);
    g.act(0).payAuto();
    g.act(0).chooseCards(TITAN);
    // What the spell reads is its own memory of the card, not the card: it does not depend on the card still being in the hand.
    expect(g.object({ name: SWEEP, zone: 'stack' }).stack?.revealedCard).toEqual({
      manaValue: 5,
      power: 6,
    });
  });

  test('"if its power is less than or equal to the revealed card\'s power" exiles the target', () => {
    const g = build();
    // Power 6 revealed: Serra Angel (4) is exiled.
    g.act(0).cast(SNIPE, { targets: ['Serra Angel'] });
    g.act(0).payAuto();
    g.act(0).chooseCards(TITAN);
    g.passAll();
    g.expect.zone('Serra Angel', 'exile', { seat: 1 });
  });

  test('a target with more power than the revealed card is left alone', () => {
    const g = build();
    // Power 2 revealed: Serra Angel (4) is greater, so the spell does nothing.
    g.act(0).cast(SNIPE, { targets: ['Serra Angel'] });
    g.act(0).payAuto();
    g.act(0).chooseCards(SMALL_TITAN);
    g.passAll();
    g.expect.zone('Serra Angel', 'battlefield', { seat: 1 });
  });
});
