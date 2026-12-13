// Free casts with a mana value limit (Prismari Performance deck, group C): Muse Vortex and Reinterpret, the REAL Oracle text of the golden corpus read through the grammar with no override
// and played through applyAction (CR 701.13 exile, 608.2g a spell cast as an effect resolves, 118.9 without paying its mana cost, 202.3 mana value, 107.3a X, 401.4 the library,
// 701.6a counter, 608.2h last-known information). Stand-in cards are SYNTHETIC (named so), with invented power and toughness.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed, parseOnly, spellCard } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const vortex = real('Muse Vortex');
const reinterpret = real('Reinterpret');

test.each([
  ['Muse Vortex', vortex],
  ['Reinterpret', reinterpret],
] as const)('%s is a valid card', (_name, card) => {
  expect(validateCard(card)).toEqual([]);
});

/** An instant of mana value 1. */
const zap = parsed('SYNTHETIC Parsed Zap', 'Instant', 'You gain 2 life.', {
  manaCost: '{U}',
  colors: ['U'],
});
/** A sorcery of mana value 3 (the limit when X is 3). */
const warm = parsed('SYNTHETIC Parsed Warm', 'Sorcery', 'You gain 3 life.', {
  manaCost: '{2}{U}',
  colors: ['U'],
});
/** A sorcery of mana value 5: over the limit when X is 3. */
const huge = parsed('SYNTHETIC Parsed Huge', 'Sorcery', 'You gain 5 life.', {
  manaCost: '{4}{U}',
  colors: ['U'],
});
const bear = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', 'Vigilance', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});

function name(g: ScenarioGame, id: string): string {
  const card = g.state.objects[id as keyof typeof g.state.objects]?.card;
  const def = card === null || card === undefined ? undefined : g.state.cards[card];
  return def === undefined ? '?' : (g.state.definitions[def.definition]?.name ?? '?');
}

function offered(g: ScenarioGame): string[] {
  const d = g.state.pending;
  if (d === null || d.kind !== 'chooseCards') throw new Error(`pending is ${d?.kind}`);
  return d.legal.map((id) => name(g, id)).sort();
}

describe('Muse Vortex: exile the top X, cast one free, split the rest (CR 701.13, 608.2g, 118.9, 202.3, 401.4)', () => {
  /** Seat 0 casts Muse Vortex for X = 3 with `top` on its library, in a game of `seats` players. */
  function game(top: readonly string[], seats: 2 | 3 | 4 = 2) {
    let b = scenario({ seats })
      .define(vortex)
      .define(zap)
      .define(warm)
      .define(huge)
      .define(bear)
      .seat(0)
      .life(20)
      .hand(vortex.name)
      .pool('UUUUU')
      .library(...top, 'Island', 'Island', 'Island');
    for (let s = 1; s < seats; s++) {
      b = b
        .seat(s as 1 | 2 | 3)
        .life(20)
        .library('Island', 'Island', 'Island');
    }
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(vortex.name, { pay: true, x: 3 });
    g.passAll();
    return g;
  }

  test('only an instant or sorcery with mana value at most X is offered; the one cast is cast free', () => {
    const g = game([zap.name, huge.name, bear.name]);
    g.expect.pending('chooseCards', 0);
    expect(offered(g)).toEqual([zap.name]);
    g.act(0).chooseCards(zap.name);
    // The spell cast is on the stack while Vortex finishes (CR 608.2g); the others are already split.
    g.passAll();
    g.expect.life(0, 22);
    g.expect.zone(zap.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('the instants and sorceries not cast go to the hand, every other card to the bottom of the library', () => {
    const g = game([zap.name, huge.name, bear.name]);
    g.act(0).chooseCards(zap.name);
    g.passAll();
    g.expect.zone(huge.name, 'hand', { seat: 0 });
    g.expect.zone(zap.name, 'graveyard', { seat: 0 });
    g.expect.zone(bear.name, 'library', { seat: 0 });
    const library = g.state.seats[0]?.library ?? [];
    expect(name(g, library[library.length - 1] ?? '')).toBe(bear.name);
    // The 3 exiled, 1 cast, 1 into the hand, 1 under the library: 3 of the library cards remain above it.
    g.expect.librarySize(0, 4);
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('declining the cast puts every exiled instant and sorcery into the hand', () => {
    const g = game([zap.name, warm.name, bear.name]);
    expect(offered(g)).toEqual([warm.name, zap.name].sort());
    g.act(0).chooseCards();
    g.expect.zone(zap.name, 'hand', { seat: 0 });
    g.expect.zone(warm.name, 'hand', { seat: 0 });
    g.expect.zone(bear.name, 'library', { seat: 0 });
    g.expect.life(0, 20);
    g.expect.handSize(0, 2);
  });

  test('a spell with mana value equal to X is cast', () => {
    const g = game([warm.name, bear.name, 'Island']);
    expect(offered(g)).toEqual([warm.name]);
    g.act(0).chooseCards(warm.name);
    g.passAll();
    g.expect.life(0, 23);
    g.expect.handSize(0, 0);
  });

  test('nothing to cast: the question is not asked and the split still happens', () => {
    const g = game([huge.name, bear.name, 'Island']);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(huge.name, 'hand', { seat: 0 });
    g.expect.zone(bear.name, 'library', { seat: 0 });
    g.expect.zone('Island', 'library', { seat: 0 });
  });

  test('X is announced as the spell is cast: X of 1 exiles one card', () => {
    const g = scenario()
      .define(vortex)
      .define(zap)
      .define(huge)
      .seat(0)
      .life(20)
      .hand(vortex.name)
      .pool('UUU')
      .library(huge.name, zap.name, 'Island')
      .seat(1)
      .life(20)
      .library('Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(vortex.name, { pay: true, x: 1 });
    g.passAll();
    // Only the top card (mana value 5, over the limit of 1) was exiled; it goes to the hand.
    g.expect.zone(huge.name, 'hand', { seat: 0 });
    g.expect.zone(zap.name, 'library', { seat: 0 });
    g.expect.librarySize(0, 2);
  });

  test.each([3, 4] as const)(
    'with %i seats: only the library of the caster is touched',
    (seats) => {
      const g = game([zap.name, huge.name, bear.name], seats);
      g.act(0).chooseCards(zap.name);
      g.passAll();
      for (let s = 1; s < seats; s++) g.expect.librarySize(s as 1 | 2 | 3, 3);
      g.expect.life(0, 22);
      g.expect.zone(huge.name, 'hand', { seat: 0 });
      g.expect.invariants();
    },
  );
});

describe('Reinterpret: counter, then cast a spell with equal or lesser mana value from the hand free (CR 701.6a, 608.2g, 118.9, 202.3, 608.2h)', () => {
  /** The spell that gets countered: mana value 3. */
  const target = parsed('SYNTHETIC Parsed Target', 'Creature — Elf', 'Vigilance', {
    manaCost: '{2}{G}',
    power: '2',
    toughness: '2',
    colors: ['G'],
  });
  const equal = parsed('SYNTHETIC Parsed Equal', 'Creature — Bear', 'Vigilance', {
    manaCost: '{2}{G}',
    power: '3',
    toughness: '3',
    colors: ['G'],
  });
  const big = parsed('SYNTHETIC Parsed Big', 'Creature — Giant', 'Vigilance', {
    manaCost: '{4}{G}',
    power: '5',
    toughness: '5',
    colors: ['G'],
  });

  function reinterpretGame(hand: readonly string[], seats: 2 | 3 | 4 = 2) {
    let b = scenario({ seats })
      .define(reinterpret)
      .define(target)
      .define(equal)
      .define(big)
      .define(zap)
      .define(warm)
      .define(huge)
      .seat(0)
      .life(20)
      .hand(reinterpret.name, ...hand)
      .pool('URCC')
      .library('Island', 'Island');
    for (let s = 1; s < seats; s++) {
      b = b
        .seat(s as 1 | 2 | 3)
        .life(20)
        .library('Island', 'Island');
    }
    // Seat 1 casts the spell that is then countered.
    b = b.seat(1).hand(target.name).pool('GCC');
    const g = b.at('precombatMain', { active: 1, turn: 1 }).build();
    g.act(1).cast(target.name, { pay: true });
    g.pass(); // seat 1 passes: the others may respond
    for (let s = 2; s < seats; s++) g.pass(s as 2 | 3);
    g.act(0).cast(reinterpret.name, { pay: true, targets: [target.name] });
    g.passAll();
    return g;
  }

  test('the target is countered, then only spells with mana value at most its own, no lands, are offered', () => {
    const g = reinterpretGame([zap.name, equal.name, big.name, warm.name, huge.name, 'Island']);
    g.expect.zone(target.name, 'graveyard', { seat: 1 });
    g.expect.pending('chooseCards', 0);
    expect(offered(g)).toEqual([equal.name, warm.name, zap.name].sort());
  });

  test('the spell chosen is cast without paying its mana cost and resolves', () => {
    const g = reinterpretGame([equal.name, big.name]);
    g.act(0).chooseCards(equal.name);
    g.passAll();
    g.expect.zone(equal.name, 'battlefield', { seat: 0 });
    g.expect.zone(big.name, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('a spell with greater mana value is never offered', () => {
    const g = reinterpretGame([big.name, huge.name]);
    g.expect.zone(target.name, 'graveyard', { seat: 1 });
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.handSize(0, 2);
  });

  test('declining casts nothing', () => {
    const g = reinterpretGame([zap.name, equal.name]);
    g.act(0).chooseCards();
    g.expect.handSize(0, 2);
    g.expect.life(0, 20);
  });

  test('an instant is cast free too', () => {
    const g = reinterpretGame([zap.name, big.name]);
    g.act(0).chooseCards(zap.name);
    g.passAll();
    g.expect.life(0, 22);
    g.expect.zone(zap.name, 'graveyard', { seat: 0 });
  });

  test.each([3, 4] as const)(
    'with %i seats: the same offer, whoever cast the countered spell',
    (seats) => {
      const g = reinterpretGame([zap.name, big.name], seats);
      g.expect.zone(target.name, 'graveyard', { seat: 1 });
      expect(offered(g)).toEqual([zap.name]);
      g.act(0).chooseCards(zap.name);
      g.passAll();
      g.expect.life(0, 22);
      g.expect.invariants();
    },
  );
});

describe('what the grammar makes of the real texts, and what it refuses (never half run)', () => {
  test('Muse Vortex is an exile of X cards, a free cast of an instant or sorcery with mana value at most X, and a split of what is left', () => {
    const spec = [{ types: ['instant'] }, { types: ['sorcery'] }];
    expect(vortex.faces[0]?.spell).toMatchObject({
      x: true,
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'exileTop', count: { kind: 'x' } },
          {
            kind: 'castFree',
            objects: { kind: 'moved' },
            filter: { anyOf: spec, manaValueAtMost: { kind: 'x' } },
          },
          {
            kind: 'moveToZone',
            objects: { kind: 'moved' },
            to: 'hand',
            restToBottomRandom: { anyOf: spec },
          },
        ],
      },
    });
  });

  test('Reinterpret is a counter, then a free cast from the hand limited by the mana value of the target', () => {
    expect(reinterpret.faces[0]?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'counter', objects: { kind: 'target' } },
        {
          kind: 'castFree',
          objects: {
            kind: 'choose',
            filter: {
              zone: 'hand',
              notTypes: ['land'],
              manaValueAtMost: { kind: 'manaValueOf', of: { kind: 'target' } },
            },
          },
        },
      ],
    });
  });

  const MUSE =
    "Exile the top X cards of your library. You may cast an instant or sorcery spell with mana value X or less from among them without paying its mana cost. Then put the exiled instant and sorcery cards that weren't cast this way into your hand and the rest on the bottom of your library in a random order.";

  test.each([
    // The rest goes elsewhere.
    MUSE.replace('on the bottom of your library in a random order', 'into your graveyard'),
    // A different limit or kind of spell.
    MUSE.replace('mana value X or less', 'mana value 3 or less'),
    MUSE.replace('an instant or sorcery spell', 'a creature spell'),
    // No cast: the last sentence is about cards that were not cast.
    MUSE.replace(
      ' You may cast an instant or sorcery spell with mana value X or less from among them without paying its mana cost.',
      '',
    ),
  ])('Muse Vortex with a changed wording is unsupported: %s', (text) => {
    const imported = parseOnly(
      spellCard('SYNTHETIC Vortex Near', text, { type: 'Sorcery', manaCost: '{X}{U}{U}' }),
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test('Muse Vortex text on a spell with no X in its cost is unsupported', () => {
    const imported = parseOnly(
      spellCard('SYNTHETIC Vortex No X', MUSE, { type: 'Sorcery', manaCost: '{3}{U}{U}' }),
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test.each([
    // No spell was named before: "equal or lesser" has nothing to be measured against.
    'You may cast a spell with equal or lesser mana value from your hand without paying its mana cost.',
    // Counter, but a creature spell only.
    'Counter target spell. You may cast a creature spell with equal or lesser mana value from your hand without paying its mana cost.',
    'Counter target spell. You may cast a spell with equal or lesser mana value from your graveyard without paying its mana cost.',
  ])('Reinterpret with a changed wording is unsupported: %s', (text) => {
    const imported = parseOnly(
      spellCard('SYNTHETIC Reinterpret Near', text, { manaCost: '{2}{U}{R}' }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});
