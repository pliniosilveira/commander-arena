// Vault 21: House Gambit (deck support issue 125): chapter III reveals up to five nonland cards from the hand and makes a Treasure for each of them that has the same mana value as
// another card revealed this way. The REAL card of the golden corpus (real Oracle text) is imported through the grammar only; the chapter text itself is played through applyAction
// as a SYNTHETIC instant, in a game of three players.
// Rules read with `pnpm rule`: CR 701.20a and 701.20b (revealing a card shows it, it stays in its zone), CR 202.3 and 202.3e (mana value; X is 0 outside the stack), CR 608.2d (the
// player chooses as the effect says), CR 608.2c (an instruction that reads what an earlier one did), CR 111.10a (Treasure tokens).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const VAULT = real('Vault 21: House Gambit');

const CHAPTER =
  'Reveal up to five nonland cards from your hand. For each of those cards that has the same mana value as another card revealed this way, create a Treasure token.';
const GAMBIT = parsed('SYNTHETIC Gambit', 'Instant', CHAPTER, { manaCost: '{R}', colors: ['R'] });
const card = (name: string, cost: string) =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Bear', '', {
    manaCost: cost,
    power: '1',
    toughness: '1',
    colors: ['R'],
  });
const A = card('A', '{1}{R}');
const B = card('B', '{1}{G}');
const C = card('C', '{3}{R}');
const D = card('D', '{R}');
const E = card('E', '{R}{R}');
const XSPELL = parsed('SYNTHETIC X Spell', 'Sorcery', 'Draw a card.', {
  manaCost: '{X}{R}',
  colors: ['R'],
});
const FILLER = Array.from({ length: 12 }, () => 'Forest');

type Game = ReturnType<ReturnType<typeof scenario>['build']>;

const play = (...hand: readonly CardDefinition[]): Game => {
  let s = scenario({ seats: 3 }).define(GAMBIT);
  for (const c of [A, B, C, D, E, XSPELL]) s = s.define(c);
  const g = s
    .seat(0)
    .hand(GAMBIT.name, ...hand.map((c) => c.name), 'Mountain')
    .battlefield('Mountain')
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(GAMBIT.name, { pay: true });
  g.passAll();
  return g;
};
const treasures = (g: Game) => g.find({ name: 'Treasure', zone: 'battlefield', seat: 0 }).length;

describe('the card', () => {
  test('Vault 21: House Gambit is supported and valid', () => {
    expect(validateCard(VAULT)).toEqual([]);
    expect(validateCard(GAMBIT)).toEqual([]);
  });

  test('chapter III reveals up to five nonland cards, then counts those that share a mana value', () => {
    expect(GAMBIT.faces[0]?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        {
          kind: 'handCards',
          player: { kind: 'you' },
          count: 5,
          upTo: true,
          reveal: true,
          filter: { zone: 'hand', notTypes: ['land'] },
        },
        {
          kind: 'createToken',
          count: { kind: 'movedCount', sharingManaValue: true },
        },
      ],
    });
  });
});

describe('Vault 21 chapter III (CR 701.20a, 202.3, 608.2d)', () => {
  test('the player chooses among the nonland cards only, up to five, none included, and the choice is public', () => {
    const g = play(A, B, C);
    expect(g.state.pending?.kind).toBe('chooseCards');
    expect(g.state.pending?.seat).toBe(0);
    if (g.state.pending?.kind === 'chooseCards') {
      expect(g.state.pending.purpose).toBe('handChoice');
      // The Mountain is a land: three cards to choose from.
      expect(g.state.pending.legal).toHaveLength(3);
      expect(g.state.pending.min).toBe(0);
      // Up to five, and there are three cards to name.
      expect(g.state.pending.max).toBe(3);
      expect(g.state.pending.reveal).toBe(true);
    }
  });

  test('two cards with the same mana value make two Treasures; the others make none', () => {
    const g = play(A, B, C);
    g.act(0).chooseCards(A.name, B.name, C.name);
    expect(treasures(g)).toBe(2);
    // CR 701.20b: revealing moves nothing.
    g.expect.zone(A.name, 'hand', { seat: 0 });
    expect(g.events.some((e) => e.kind === 'cardsRevealed' && e.from === 'hand')).toBe(true);
    g.expect.invariants();
  });

  test('a card that shares its mana value only with a card not revealed makes no Treasure', () => {
    const g = play(A, B, C);
    g.act(0).chooseCards(A.name, C.name);
    expect(treasures(g)).toBe(0);
  });

  test('revealing none makes none', () => {
    const g = play(A, B);
    g.act(0).chooseCards();
    expect(treasures(g)).toBe(0);
  });

  test('three cards of one mana value make three Treasures', () => {
    const g = play(A, B, E);
    g.act(0).chooseCards(A.name, B.name, E.name);
    expect(treasures(g)).toBe(3);
  });

  test('an {X} in the mana cost is 0 in the hand (CR 202.3e): {X}{R} has mana value 1, like {R}', () => {
    const g = play(XSPELL, D);
    g.act(0).chooseCards(XSPELL.name, D.name);
    expect(treasures(g)).toBe(2);
  });

  test('with no nonland card in the hand nothing is asked', () => {
    const g = play();
    expect(g.state.pending?.kind).toBe('priority');
    expect(treasures(g)).toBe(0);
  });
});
