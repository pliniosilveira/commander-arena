// "... unless you sacrifice another creature / two lands / four creatures" (Apocalypse Demon, Demonlord of Ashmouth, Cosmic Larva, Rathi Dragon, Mold Demon, Primeval Force, Hecatomb,
// Psychic Allergy, Jokulmorder), SYNTHETIC cards with the real wording: the controller of the ability pays by sacrificing that many permanents that match, or the instruction happens.
// Pins (read from the CR text): CR 701.21a (Sacrifice), CR 118.12a (an "unless" cost the player may pay), CR 118.3 (a cost that cannot be paid is not paid), CR 603.2.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const LARVA = parsed(
  'SYNTHETIC Parsed Larva',
  'Creature — Beast',
  'At the beginning of your upkeep, sacrifice ~ unless you sacrifice two lands.',
  { manaCost: '{1}{R}{R}', colors: ['R'], power: '7', toughness: '6' },
);
const DEMON = parsed(
  'SYNTHETIC Parsed Demon',
  'Creature — Demon',
  'At the beginning of your upkeep, tap ~ unless you sacrifice another creature.',
  { manaCost: '{4}{B}{B}', colors: ['B'], power: '6', toughness: '6' },
);
const DRAGON = parsed(
  'SYNTHETIC Parsed Dragon',
  'Creature — Dragon',
  'When ~ enters, sacrifice it unless you sacrifice two Mountains.',
  { manaCost: '{2}{R}{R}', colors: ['R'], power: '5', toughness: '5' },
);
const BEAR = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});
const FILLER = Array.from({ length: 8 }, () => 'Island');

describe('the cards are valid', () => {
  test.each([LARVA, DEMON, DRAGON])('%#', (card) => {
    expect(validateCard(card as CardDefinition)).toEqual([]);
  });
});

describe('wordings that stay unread are dropped whole', () => {
  test.each([
    'At the beginning of your upkeep, sacrifice ~ unless you sacrifice ~.',
    'At the beginning of your upkeep, sacrifice ~ unless you sacrifice a land and a creature.',
    'At the beginning of your upkeep, sacrifice ~ unless you sacrifice any number of lands.',
    'At the beginning of your upkeep, sacrifice ~ unless you sacrifice X lands.',
  ])('%s', (text) => {
    expect(dropped(text, 'creature'), text).toBeDefined();
  });
});

describe('Cosmic Larva: "sacrifice ~ unless you sacrifice two lands" (CR 701.21a, 118.12a)', () => {
  const board = (lands: number) => {
    const b = scenario()
      .define(LARVA)
      .seat(0)
      .battlefield(LARVA.name)
      .library(...FILLER);
    if (lands > 0) b.battlefield('Mountain', { count: lands });
    const g = b
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('upkeep', { turn: 5 });
    return g;
  };

  test('sacrificing two lands keeps it', () => {
    const g = board(3);
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.act(0).choosePermanents('Mountain[0]', 'Mountain[1]');
    g.expect.zone('Mountain', 'graveyard', { seat: 0, count: 2 });
    g.expect.zone('Mountain', 'battlefield', { seat: 0, count: 1 });
    g.expect.zone(LARVA.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('declining sacrifices it and keeps the lands', () => {
    const g = board(3);
    g.passAll();
    g.act(0).decline();
    g.expect.zone(LARVA.name, 'graveyard', { seat: 0 });
    g.expect.zone('Mountain', 'battlefield', { seat: 0, count: 3 });
  });

  test('with one land it cannot be paid (CR 118.3): it is sacrificed without a question', () => {
    const g = board(1);
    g.passAll();
    g.expect.zone(LARVA.name, 'graveyard', { seat: 0 });
    g.expect.zone('Mountain', 'battlefield', { seat: 0, count: 1 });
  });
});

describe('a demon: "tap ~ unless you sacrifice another creature"', () => {
  const board = (bears: number) => {
    const b = scenario()
      .define(DEMON)
      .define(BEAR)
      .seat(0)
      .battlefield(DEMON.name, { label: 'demon' })
      .library(...FILLER);
    if (bears > 0) b.battlefield(BEAR.name, { count: bears });
    const g = b
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('upkeep', { turn: 5 });
    return g;
  };

  test('sacrificing another creature keeps it untapped', () => {
    const g = board(1);
    g.passAll();
    g.act(0).accept();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
    g.expect.tapped('demon', false);
  });

  test('the demon itself is not another creature: alone, it is tapped without a question', () => {
    const g = board(0);
    g.passAll();
    g.expect.tapped('demon', true);
    g.expect.zone(DEMON.name, 'battlefield', { seat: 0 });
  });

  test('declining taps it', () => {
    const g = board(1);
    g.passAll();
    g.act(0).decline();
    g.expect.tapped('demon', true);
    g.expect.zone(BEAR.name, 'battlefield', { seat: 0 });
  });
});

describe('a dragon: "When ~ enters, sacrifice it unless you sacrifice two Mountains"', () => {
  const cast = () => {
    const g = scenario()
      .define(DRAGON)
      .seat(0)
      .hand(DRAGON.name)
      .battlefield('Mountain', { count: 4 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(DRAGON.name, { pay: true });
    g.passAll();
    return g;
  };

  test('two Mountains sacrificed keep it', () => {
    const g = cast();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.act(0).choosePermanents('Mountain[0]', 'Mountain[1]');
    g.expect.zone('Mountain', 'graveyard', { seat: 0, count: 2 });
    g.expect.zone(DRAGON.name, 'battlefield', { seat: 0 });
  });

  test('declining sacrifices it', () => {
    const g = cast();
    g.act(0).decline();
    g.expect.zone(DRAGON.name, 'graveyard', { seat: 0 });
    g.expect.zone('Mountain', 'battlefield', { seat: 0, count: 4 });
  });

  test('the cost is two permanents of the subtype, of the payer', () => {
    const [enters] =
      readAll('When ~ enters, sacrifice it unless you sacrifice two Mountains.', 'creature')
        .abilities ?? [];
    expect(enters).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'unlessPays',
        player: { kind: 'you' },
        cost: [{ kind: 'sacrifice', count: 2, what: { subtypes: ['Mountain'] } }],
      },
    });
  });
});
