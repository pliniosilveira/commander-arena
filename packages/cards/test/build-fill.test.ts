/** The deterministic deck filler (issue 1174). All cards are SYNTHETIC; see build-helpers.ts. */
import { describe, expect, test } from 'vitest';
import {
  cardRoles,
  checkDeck,
  colorWeights,
  fillDeck,
  landFitsIdentity,
  spellFitsIdentity,
  splitByWeight,
} from '../src/build/index';
import { isBasicLand, validateDeck } from '../src/validate/index';
import { candidate, fullPool, many, RAMP_TEXT, ranked } from './build-helpers';
import { card, legend } from './validate-helpers';

const commander = legend('Synthetic Golgari Commander', ['B', 'G'], { manaCost: '{B}{G}' });

function count(main: ReturnType<typeof fillDeck>['main'], role: string): number {
  return main
    .filter((entry) => cardRoles(entry.card).includes(role as never))
    .reduce((sum, entry) => sum + entry.count, 0);
}

describe('fillDeck', () => {
  test('fills a legal 100-card deck that meets every target', () => {
    const result = fillDeck({ commanders: [commander], pool: fullPool() });
    expect(validateDeck({ commanders: [commander], main: result.main }).ok).toBe(true);
    expect(count(result.main, 'land')).toBe(36);
    expect(count(result.main, 'ramp')).toBeGreaterThanOrEqual(10);
    expect(count(result.main, 'draw')).toBeGreaterThanOrEqual(10);
    expect(count(result.main, 'removal')).toBeGreaterThanOrEqual(8);
    expect(count(result.main, 'wipe')).toBeGreaterThanOrEqual(2);
    expect(count(result.main, 'wipe')).toBeLessThanOrEqual(3);
    expect(result.shortfalls).toEqual([]);
    expect(result.skipped).toEqual([]);
  });

  test('the same pool in another order gives the same deck', () => {
    const pool = fullPool();
    const names = (p: typeof pool) =>
      fillDeck({ commanders: [commander], pool: p }).main.map((e) => `${e.count} ${e.card.name}`);
    expect(names([...pool].reverse())).toEqual(names(pool));
  });

  test('never adds an unsupported, off-identity or excluded card', () => {
    const unsupported = candidate(
      ranked('Synthetic Unsupported Rock', 0, { typeLine: 'Artifact', text: RAMP_TEXT }),
      false,
    );
    const red = candidate(
      ranked('Synthetic Red Rock', 0, { typeLine: 'Artifact', text: RAMP_TEXT, identity: ['R'] }),
    );
    const excluded = candidate(
      ranked('Synthetic Excluded Rock', 0, { typeLine: 'Artifact', text: RAMP_TEXT }),
    );
    const result = fillDeck({
      commanders: [commander],
      pool: [unsupported, red, excluded, ...fullPool()],
      exclude: ['Synthetic Excluded Rock'],
    });
    const names = result.main.map((e) => e.card.name);
    expect(names).not.toContain('Synthetic Unsupported Rock');
    expect(names).not.toContain('Synthetic Red Rock');
    expect(names).not.toContain('Synthetic Excluded Rock');
  });

  test('adds must-haves and picks first, and says why one could not go in', () => {
    const pool = fullPool();
    const unsupported = candidate(
      ranked('Synthetic Broken Card', 5000, { typeLine: 'Enchantment' }),
      false,
    );
    const pet = candidate(
      ranked('Synthetic Pet Card', 9000, { typeLine: 'Enchantment', identity: ['G'] }),
    );
    const result = fillDeck({
      commanders: [commander],
      pool: [...pool, unsupported, pet],
      mustInclude: ['Synthetic Pet Card', 'Synthetic Broken Card'],
      picks: ['Synthetic Missing Card'],
    });
    expect(result.main.map((e) => e.card.name)).toContain('Synthetic Pet Card');
    expect(result.skipped).toEqual([
      { name: 'Synthetic Broken Card', reason: 'unsupported' },
      { name: 'Synthetic Missing Card', reason: 'not found' },
    ]);
  });

  test('keeps to the Game Changer cap', () => {
    const changers = many('Changer', 5, {
      typeLine: 'Artifact',
      text: RAMP_TEXT,
      gameChanger: true,
    }).map((c) => ({
      ...c,
      stored: { ...c.stored, edhrecRank: 0 },
    }));
    const result = fillDeck({
      commanders: [commander],
      pool: [...changers, ...fullPool()],
      targets: { maxGameChangers: 2 },
    });
    expect(result.main.filter((e) => e.card.gameChanger === true)).toHaveLength(2);
  });

  test('keeps to the tutor cap, for picks and for the filler alike', () => {
    const tutorText = 'Search your library for a card, put it into your hand, then shuffle.';
    const tutors = many('Tutor', 4, { typeLine: 'Sorcery', text: tutorText }).map((c) => ({
      ...c,
      stored: { ...c.stored, edhrecRank: 0 },
    }));
    const pool = [...tutors, ...fullPool()];
    const none = fillDeck({
      commanders: [commander],
      pool,
      picks: [tutors[0]?.stored.name ?? ''],
      targets: { maxTutors: 0 },
    });
    expect(none.main.filter((e) => cardRoles(e.card).includes('tutor'))).toHaveLength(0);
    expect(none.skipped).toContainEqual({
      name: tutors[0]?.stored.name,
      reason: 'too many tutors',
    });
    const one = fillDeck({ commanders: [commander], pool, targets: { maxTutors: 1 } });
    expect(one.main.filter((e) => cardRoles(e.card).includes('tutor'))).toHaveLength(1);
  });

  test('says what the pool could not supply', () => {
    const pool = fullPool().filter((c) => !cardRoles(c.stored).includes('ramp'));
    const result = fillDeck({ commanders: [commander], pool });
    expect(result.shortfalls).toContain('only 0 ramp cards of 10');
    expect(validateDeck({ commanders: [commander], main: result.main }).ok).toBe(true);
  });

  test('leaves out a fetch land that finds none of the deck basic land types', () => {
    const wrong = card('Synthetic Wrong Fetch', {
      typeLine: 'Land',
      text: 'Pay 1 life, Sacrifice this land: Search your library for a Plains or Island card, put it onto the battlefield, then shuffle.',
    });
    const right = card('Synthetic Right Fetch', {
      typeLine: 'Land',
      text: 'Pay 1 life, Sacrifice this land: Search your library for a Swamp or Mountain card, put it onto the battlefield, then shuffle.',
    });
    expect(landFitsIdentity(wrong, ['B', 'G'])).toBe(false);
    expect(landFitsIdentity(right, ['B', 'G'])).toBe(true);
    const result = fillDeck({
      commanders: [commander],
      pool: [
        candidate({ ...wrong, edhrecRank: 0 }),
        candidate({ ...right, edhrecRank: 0 }),
        ...fullPool(),
      ],
    });
    const names = result.main.map((e) => e.card.name);
    expect(names).toContain('Synthetic Right Fetch');
    expect(names).not.toContain('Synthetic Wrong Fetch');
  });

  test('leaves out a card that only helps spells of other colors, unless it is picked', () => {
    const helper = (name: string, text: string) =>
      ranked(`Synthetic ${name}`, 0, { typeLine: 'Artifact', text });
    const red = helper('Red Medal', 'Red spells you cast cost {1} less to cast.');
    const black = helper('Black Medal', 'Black spells you cast cost {1} less to cast.');
    const result = (picks: string[]) =>
      fillDeck({
        commanders: [commander],
        pool: [candidate(red), candidate(black), ...fullPool()],
        picks,
      }).main.map((e) => e.card.name);
    expect(result([])).toContain('Synthetic Black Medal');
    expect(result([])).not.toContain('Synthetic Red Medal');
    expect(result(['Synthetic Red Medal'])).toContain('Synthetic Red Medal');
  });

  test.each([
    ['Red spells you cast cost {1} less to cast.', false],
    ['Whenever you cast a white spell, you gain 1 life.', false],
    ['Blue spells and red spells you cast cost {1} less to cast.', false],
    ['Green spells and red spells you cast cost {1} less to cast.', true],
    ['Each red or green instant or sorcery spell you cast has conspire.', true],
    ['Artifact spells you cast cost {1} less to cast.', true],
    ['Artifact and red spells you cast cost {1} less to cast.', true],
    ['Whenever you cast a spell, create a 1/1 white Bird creature token.', true],
    ['Red spells your opponents cast cost {2} more to cast.', true],
    ['Destroy target white creature.', true],
  ])('in a black-green deck, "%s" fits: %s', (text, fits) => {
    expect(spellFitsIdentity(card('Synthetic Helper', { text }), ['B', 'G'])).toBe(fits);
  });

  test('splits the basic lands by the colored mana symbols of the spells', () => {
    const black = card('Synthetic Black Spell', { manaCost: '{2}{B}{B}{B}' });
    const green = card('Synthetic Green Spell', { manaCost: '{G}' });
    const weights = colorWeights([black, green]);
    expect(weights.B).toBe(3);
    expect(weights.G).toBe(1);
    expect(Object.fromEntries(splitByWeight(8, ['B', 'G'], weights))).toEqual({ B: 6, G: 2 });
    expect(
      Object.fromEntries(splitByWeight(5, ['B', 'G'], { W: 0, U: 0, B: 0, R: 0, G: 0 })),
    ).toEqual({
      B: 3,
      G: 2,
    });
    const result = fillDeck({ commanders: [commander], pool: fullPool() });
    const basics = result.main.filter((e) => isBasicLand(e.card));
    expect(basics.reduce((sum, e) => sum + e.count, 0)).toBeGreaterThan(0);
  });
});

describe('a commander whose color is chosen before the game (CR 903.4b)', () => {
  const piper = legend('Synthetic Piper', [], {
    text: 'If Synthetic Piper is your commander, choose a color before the game begins. Synthetic Piper is the chosen color.',
  });
  const colorsIn = (main: ReturnType<typeof fillDeck>['main']) =>
    [...new Set(main.flatMap((e) => e.card.colorIdentity))].sort();

  test('the deck is legal, in the color most of the pool has, or the color of the named cards', () => {
    const open = fillDeck({ commanders: [piper], pool: fullPool() });
    expect(validateDeck({ commanders: [piper], main: open.main }).ok).toBe(true);
    expect(colorsIn(open.main)).toEqual(['G']);
    const named = fillDeck({
      commanders: [piper],
      pool: fullPool(),
      picks: fullPool()
        .filter((c) => c.stored.colorIdentity.includes('B'))
        .slice(0, 1)
        .map((c) => c.stored.name),
      mustInclude: ['Swamp'],
    });
    expect(validateDeck({ commanders: [piper], main: named.main }).ok).toBe(true);
    expect(colorsIn(named.main)).toEqual(['B']);
  });

  test('the check of a deck in one color finds it legal and suggests that color only', () => {
    const { main } = fillDeck({ commanders: [piper], pool: fullPool() });
    const report = checkDeck({
      commanders: [candidate(piper)],
      main: main.map((e) => ({ card: candidate(e.card), count: e.count })),
      pool: fullPool(),
    });
    expect(report.legal).toBe(true);
    const suggested = new Set(report.short.flatMap((s) => s.candidates));
    const black = fullPool().filter((c) => c.stored.colorIdentity.includes('B'));
    expect(black.some((c) => suggested.has(c.stored.name))).toBe(false);
  });
});
